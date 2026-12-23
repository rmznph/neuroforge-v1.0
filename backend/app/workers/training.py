"""Training in a background process.

The engines are imported only when a run starts, because the API uses this module as well
and does not have them installed.
"""

import io
import json
import logging
import platform
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from typing import Any

import numpy as np
from celery.signals import worker_ready
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core import storage
from app.db.session import get_engine
from app.models import EpochMetrics, PreprocessingConfig, TrainingRun
from app.services.metrics import SPLITS, evaluate
from app.services.training import lock_key, report_key, run_prefix
from app.workers.celery_app import celery_app
from neural_spec import (
    Architecture,
    BaseTrainer,
    EpochResult,
    Table,
    TrainingConfig,
    TrainingDivergedError,
)

logger = logging.getLogger(__name__)

# How often results are written and commands are read, if epochs are shorter.
REPORT_SECONDS = 0.5
CHECKPOINT_SECONDS = 30
# Snapshots of the network kept for every run.
MAX_FRAMES = 40
WEEK = 7 * 24 * 60 * 60


class RunDeletedError(Exception):
    pass


class DataDeletedError(Exception):
    pass


@contextmanager
def _locked(run_id: uuid.UUID) -> Iterator[None]:
    """Show others that this process is alive. The lock disappears together with the process."""
    connection = get_engine().connect().execution_options(isolation_level="AUTOCOMMIT")
    try:
        connection.execute(select(func.pg_advisory_lock(lock_key(run_id))))
        yield
    finally:
        # Closing the connection for real, instead of returning it to the pool, frees the lock.
        connection.invalidate()
        connection.close()


def _claim(session: Session, run_id: uuid.UUID) -> TrainingRun | None:
    """Take a run from the queue, unless it was paused, deleted or taken already."""
    run = session.scalar(
        select(TrainingRun).where(TrainingRun.id == run_id).with_for_update(of=TrainingRun)
    )
    if run is None or run.status != "queued":
        return None
    run.status, run.command = "running", None
    run.started_at = run.started_at or func.now()
    session.commit()
    return run


def _load_tables(session: Session, run: TrainingRun) -> dict[str, Table]:
    """The train, validation and test rows. Some of them may have no rows."""
    preparation = run.preparation_id and session.get(PreprocessingConfig, run.preparation_id)
    if not preparation:
        raise DataDeletedError
    with np.load(io.BytesIO(storage.load(preparation.storage_key)), allow_pickle=False) as data:
        return {name: Table(data[f"X_{name}"], data[f"y_{name}"]) for name in SPLITS}


def _create_trainer(run: TrainingRun, tables: dict[str, Table]) -> BaseTrainer:
    settings = (
        Architecture.model_validate(run.version.architecture),
        run.task,
        TrainingConfig.model_validate(run.config),
        tables["train"],
        tables["validation"],
    )
    environment = {"python": platform.python_version(), "numpy": np.__version__}
    if run.engine == "pytorch":
        from pytorch_engine import Trainer, describe_device

        trainer = Trainer(*settings, device=run.device)
        environment["device"] = describe_device(trainer.device).model_dump()
    else:
        from neural_core import Trainer

        trainer = Trainer(*settings)
        environment["device"] = {"type": "cpu", "name": platform.machine()}
    run.environment = environment
    return trainer


def _evaluate(
    session: Session, run: TrainingRun, weights: dict[str, np.ndarray], tables: dict[str, Table]
) -> dict[str, Any] | None:
    """Measure the quality and save the results. A failure must not spoil a finished training."""
    from neural_core import Network

    try:
        # NumPy Core reads the weights of both engines, so they are measured in the same way.
        architecture = Architecture.model_validate(run.version.architecture)
        network = Network(architecture, run.task)
        network.load_weights(weights)
        metrics, splits = evaluate(network.output, tables, run.task)
        preparation = session.get_one(PreprocessingConfig, run.preparation_id)
        report = {"classes": preparation.report["classes"], "splits": splits}
        content = json.dumps(report, allow_nan=False).encode()
        storage.save(report_key(run), io.BytesIO(content))
        if run.engine == "pytorch":
            # Exporting needs this file, and only this process has PyTorch installed.
            from pytorch_engine.export import save_state_dict

            file = io.BytesIO()
            save_state_dict(architecture, run.task, weights, file)
            file.seek(0)
            storage.save(f"{run_prefix(run.model, run.id)}weights.pth", file)
        return metrics
    except Exception:
        logger.exception("Run %s was not evaluated", run.id)
        return None


def frame_epochs(total: int) -> set[int]:
    """Epochs to remember for watching the training again. Most of them are at the start,
    because that is when a network changes the most."""
    last = MAX_FRAMES - 1
    return {max(1, round(total * (i / last) ** 2)) for i in range(MAX_FRAMES)}


class _Reporter:
    """Writes results to the database and the storage, and reads commands of the user."""

    def __init__(self, session: Session, run: TrainingRun, trainer: BaseTrainer):
        self._session = session
        self._run = run
        self._trainer = trainer
        self._prefix = run_prefix(run.model, run.id)
        self._results: list[EpochResult] = []
        self._frame_epochs = frame_epochs(trainer.config.epochs)
        self._frames: list[dict[str, Any]] = []
        self._reported_at = self._saved_at = time.monotonic()

    def load_checkpoint(self) -> None:
        """Continue from the checkpoint, or start anew without one."""
        run = self._run
        if run.checkpoint_epoch is not None:
            content = storage.load(f"{self._prefix}checkpoint.npz")
            self._trainer.load_checkpoint(io.BytesIO(content))
        # Epochs after the checkpoint will be repeated.
        epoch = self._trainer.epoch
        self._session.execute(
            delete(EpochMetrics).where(EpochMetrics.run_id == run.id, EpochMetrics.epoch > epoch)
        )
        kept = select(EpochMetrics.result).where(EpochMetrics.run_id == run.id)
        self._frames = [frame for frame in run.frames or [] if frame["epoch"] <= epoch]
        run.frames = self._frames
        run.epochs_done = epoch
        run.seconds = sum(result["seconds"] for result in self._session.scalars(kept))
        self._session.commit()

    def add(self, result: EpochResult) -> str | None:
        """Remember an epoch. Returns a command of the user, if there is one."""
        self._results.append(result)
        if result.epoch in self._frame_epochs:
            picture = self._trainer.snapshot().model_dump(mode="json")
            # A new list, because SQLAlchemy does not see changes inside the old one.
            self._frames = [*self._frames, {"epoch": result.epoch, **picture}]
        now = time.monotonic()
        if now - self._saved_at >= CHECKPOINT_SECONDS:
            self.save_checkpoint()
        if now - self._reported_at < REPORT_SECONDS:
            return None
        return self.report()

    def report(
        self,
        status: str | None = None,
        error: str | None = None,
        metrics: dict[str, Any] | None = None,
    ) -> str | None:
        """Write the remembered epochs and, if given, the new status of the run."""
        run = self._session.scalar(
            select(TrainingRun)
            .where(TrainingRun.id == self._run.id)
            .with_for_update(of=TrainingRun)
            .execution_options(populate_existing=True)
        )
        if run is None:
            raise RunDeletedError
        for result in self._results:
            self._session.add(
                EpochMetrics(
                    run_id=run.id, epoch=result.epoch, result=result.model_dump(mode="json")
                )
            )
            run.epochs_done = result.epoch
            run.seconds += result.seconds
        if self._results:
            run.network = self._trainer.snapshot().model_dump(mode="json")
            run.frames = self._frames
        self._results.clear()
        command = run.command
        if status:
            run.status, run.error, run.command, run.metrics = status, error, None, metrics
            if status != "paused":
                run.finished_at = func.now()
        self._session.commit()
        # Written epochs are not needed any more, and there may be thousands of them.
        self._session.expunge_all()
        self._reported_at = time.monotonic()
        return command

    def save_checkpoint(self) -> None:
        """Save the state for a pause, and the weights for predictions."""
        self.report()
        checkpoint, weights = io.BytesIO(), io.BytesIO()
        self._trainer.save_checkpoint(checkpoint)
        np.savez_compressed(weights, **self._trainer.trained_weights())
        for name, file in (("checkpoint", checkpoint), ("weights", weights)):
            file.seek(0)
            storage.save(f"{self._prefix}{name}.npz", file)
        run = self._session.get(TrainingRun, self._run.id)
        if run is None:
            raise RunDeletedError
        run.checkpoint_epoch = self._trainer.epoch
        self._session.commit()
        self._saved_at = time.monotonic()


def _describe(error: Exception) -> str:
    if isinstance(error, TrainingDivergedError):
        return (
            "Ошибка сети стала бесконечной, обучение разошлось. "
            "Уменьшите скорость обучения и запустите заново."
        )
    if isinstance(error, DataDeletedError):
        return "Данные для обучения удалены. Выберите для модели другие."
    # PyTorch has its own error for the memory of a graphics card.
    if isinstance(error, MemoryError) or type(error).__name__ == "OutOfMemoryError":
        return "Не хватило памяти. Уменьшите размер батча или сеть."
    logger.exception("Training failed", exc_info=error)
    return f"Внутренняя ошибка обучения. {type(error).__name__}: {error}"[:1000]


def _train(session: Session, run: TrainingRun) -> None:
    reporter = None
    try:
        tables = _load_tables(session, run)
        trainer = _create_trainer(run, tables)
        reporter = _Reporter(session, run, trainer)
        reporter.load_checkpoint()
        status = "completed"
        for result in trainer.run():
            command = reporter.add(result)
            if command:
                status = {"pause": "paused", "stop": "stopped"}[command]
                break
        reporter.save_checkpoint()
        metrics = _evaluate(session, run, trainer.trained_weights(), tables)
        reporter.report(status, metrics=metrics)
    except RunDeletedError:
        logger.info("Run %s was deleted during training", run.id)
    except Exception as error:
        message = _describe(error)
        session.rollback()
        if reporter:
            with suppress(RunDeletedError):
                reporter.report("failed", message)
        else:
            run.status, run.error, run.finished_at = "failed", message, func.now()
            session.commit()


# The run is taken from the queue at once: Redis would deliver a long task again after an hour.
# A run whose worker is lost is noticed through its lock.
@celery_app.task(acks_late=False, soft_time_limit=WEEK, time_limit=WEEK + 60)
def train_run(run_id: str) -> None:
    with _locked(uuid.UUID(run_id)), Session(get_engine(), expire_on_commit=False) as session:
        run = _claim(session, uuid.UUID(run_id))
        if run is not None:
            _train(session, run)


@celery_app.task(acks_late=False)
def evaluate_run(run_id: str) -> None:
    """Evaluate a run that ended without it, for example one made by an older version."""
    with Session(get_engine(), expire_on_commit=False) as session:
        run = session.get(TrainingRun, uuid.UUID(run_id))
        if run is None or run.metrics is not None:
            return
        content = storage.load(f"{run_prefix(run.model, run.id)}weights.npz")
        with np.load(io.BytesIO(content), allow_pickle=False) as file:
            run.metrics = _evaluate(session, run, dict(file), _load_tables(session, run))
        session.commit()


@worker_ready.connect
def queue_waiting_runs(sender, **_) -> None:
    """Redis forgets its queue when it restarts. Extra messages do no harm."""
    if "training" not in sender.app.amqp.queues.consume_from:
        return
    with Session(get_engine()) as session:
        query = select(TrainingRun.id).where(TrainingRun.status == "queued")
        for run_id in session.scalars(query.order_by(TrainingRun.updated_at)):
            train_run.delay(str(run_id))
        query = select(TrainingRun.id).where(
            TrainingRun.status.in_(["completed", "stopped"]),
            TrainingRun.metrics.is_(None),
            TrainingRun.checkpoint_epoch.is_not(None),
            TrainingRun.preparation_id.is_not(None),
        )
        for run_id in session.scalars(query):
            evaluate_run.delay(str(run_id))


def start(run: TrainingRun, session: Session) -> None:
    """Queue a run that is already committed."""
    try:
        train_run.delay(str(run.id))
    except train_run.OperationalError:
        logger.exception("The task queue is unavailable")
        run.status = "failed"
        run.error = "Очередь задач недоступна. Попробуйте позже."
        session.commit()
