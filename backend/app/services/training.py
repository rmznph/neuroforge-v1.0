"""Starting, pausing and stopping training runs.

The API only changes statuses. Training itself happens in `app.workers.training`.
"""

import io
import uuid
from importlib.util import find_spec
from typing import Any

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core import storage
from app.core.config import get_settings
from app.db import run_lock
from app.models import (
    Dataset,
    DatasetVersion,
    Model,
    ModelVersion,
    PreprocessingConfig,
    TrainingRun,
)
from app.schemas.training import TrainingRunCreate
from app.services.models import data_shape, model_prefix
from neural_spec import (
    Architecture,
    TrainingConfig,
    analyse,
    layer_chain,
    resolve_loss,
    take_snapshot,
)


class TrainingRefusedError(Exception):
    """The message is shown to the user."""


def run_prefix(model: Model, run_id: uuid.UUID) -> str:
    return f"{model_prefix(model)}runs/{run_id}/"


def report_key(run: TrainingRun) -> str:
    return f"{run_prefix(run.model, run.id)}report.json"


def network_picture(session: Session, run: TrainingRun) -> dict[str, Any] | None:
    """The latest snapshot. Runs of older versions did not make one, so it is made from weights."""
    if run.network is None and run.status != "running" and run.checkpoint_epoch is not None:
        content = storage.load(f"{run_prefix(run.model, run.id)}weights.npz")
        chain = layer_chain(Architecture.model_validate(run.version.architecture), run.task)
        with np.load(io.BytesIO(content), allow_pickle=False) as weights:
            run.network = take_snapshot(chain, dict(weights)).model_dump(mode="json")
        session.commit()
    return run.network


def _check(
    architecture: Architecture, preparation: PreprocessingConfig, config: TrainingConfig
) -> None:
    task = preparation.config["task"]
    issues = analyse(architecture, task, data_shape(preparation)).issues
    if any(issue.severity == "error" for issue in issues):
        raise TrainingRefusedError("В этой версии сети есть ошибки. Исправьте их в редакторе.")
    try:
        resolve_loss(architecture, task, config.loss)
    except ValueError:
        raise TrainingRefusedError("Эта функция потерь не подходит к сети.") from None
    splits = preparation.report["splits"]
    if config.early_stopping and splits["validation"]["rows"] == 0:
        raise TrainingRefusedError("Для ранней остановки нужна валидационная выборка.")
    has_batch_norm = any(node.type == "batch_norm" for node in architecture.nodes)
    if has_batch_norm and min(config.batch_size, splits["train"]["rows"]) < 2:
        raise TrainingRefusedError("Для BatchNorm размер батча должен быть не меньше двух.")


def create(
    session: Session, model: Model, version: ModelVersion, body: TrainingRunCreate
) -> TrainingRun:
    """Add a run on the current data of the model. The caller queues it."""
    if model.preparation_id is None:
        raise TrainingRefusedError("Выберите для модели подготовленные данные.")
    return _create(
        session, model, version, model.preparation_id, body.engine, body.device, body.config
    )


def repeat(session: Session, run: TrainingRun) -> TrainingRun:
    """Add a run with the same network, data and settings. The caller queues it."""
    if run.preparation_id is None:
        raise TrainingRefusedError("Данные этого запуска удалены, повторить его нельзя.")
    config = TrainingConfig.model_validate(run.config)
    return _create(
        session, run.model, run.version, run.preparation_id, run.engine, run.device, config
    )


def _create(
    session: Session,
    model: Model,
    version: ModelVersion,
    preparation_id: uuid.UUID,
    engine: str,
    device: str,
    config: TrainingConfig,
) -> TrainingRun:
    # On a server the engine is installed where the training happens, not here.
    if engine == "pytorch" and get_settings().data_dir and not find_spec("pytorch_engine"):
        raise TrainingRefusedError("В этой программе есть только движок NumPy Core.")
    preparation = session.get_one(PreprocessingConfig, preparation_id)
    _check(Architecture.model_validate(version.architecture), preparation, config)

    dataset_name = session.scalar(
        select(Dataset.name)
        .join(DatasetVersion)
        .where(DatasetVersion.id == preparation.dataset_version_id)
    )
    # Locking the model gives parallel runs different numbers.
    session.refresh(model, with_for_update=True)
    last = session.scalar(
        select(func.max(TrainingRun.number)).where(TrainingRun.model_id == model.id)
    )
    splits = preparation.report["splits"]
    run = TrainingRun(
        model=model,
        number=(last or 0) + 1,
        version=version,
        preparation_id=preparation.id,
        data={
            "dataset": dataset_name,
            "target": preparation.config["target"],
            "rows": {name: split["rows"] for name, split in splits.items()},
        },
        task=preparation.config["task"],
        engine=engine,
        device="cpu" if engine == "numpy" else device,
        config=config.model_dump(mode="json"),
    )
    session.add(run)
    session.commit()
    return run


def _locked(session: Session, run: TrainingRun) -> TrainingRun:
    session.refresh(run, with_for_update={"of": TrainingRun})
    return run


def ask(session: Session, run: TrainingRun, command: str) -> None:
    """Pause or stop a run. A running one obeys at the end of the epoch."""
    _locked(session, run)
    if run.status == "running":
        # A pause must not cancel a stop that was asked for earlier.
        run.command = "stop" if run.command == "stop" else command
    elif run.status == "queued" and command == "pause":
        run.status = "paused"
    elif run.status in {"queued", "paused"} and command == "stop":
        run.status = "stopped"
        run.finished_at = func.now()
    else:
        session.rollback()
        raise TrainingRefusedError("Обучение уже не идёт.")
    session.commit()


def prepare_resume(session: Session, run: TrainingRun) -> None:
    """Put a run back into the queue. The caller starts the task."""
    _locked(session, run)
    if not run.can_resume:
        session.rollback()
        raise TrainingRefusedError("Это обучение нельзя продолжить.")
    run.status, run.error, run.command, run.finished_at = "queued", None, None, None
    run.metrics = None
    session.commit()


def fail_if_lost(session: Session, run: TrainingRun) -> None:
    """Notice that the worker of a run is gone, for example after a restart of the computer.

    The lock of a worker is freed as soon as its process ends.
    """
    if run.status != "running":
        return
    if run_lock.is_free(session, run.id):
        # The worker sets the final status before it frees the lock.
        _locked(session, run)
        if run.status == "running":
            run.status, run.command, run.finished_at = "failed", None, func.now()
            run.error = "Обучение прервалось: процесс остановили или ему не хватило памяти."
    session.commit()
