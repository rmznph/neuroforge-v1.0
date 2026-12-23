"""Background jobs. Each one ends with the status "ready" or "failed" in the database."""

import logging
import uuid
from collections.abc import Callable

from celery import Task
from celery.exceptions import SoftTimeLimitExceeded
from celery.signals import task_failure
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.db.session import get_engine
from app.models import DatasetVersion, PreprocessingConfig
from app.services import datasets
from app.services.data import DataError
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)

Job = DatasetVersion | PreprocessingConfig


def _fail(model: type[Job], job_id: str, message: str) -> None:
    with Session(get_engine()) as session:
        job = session.get(model, uuid.UUID(job_id))
        if job is not None and job.status == "processing":
            job.status = "failed"
            job.error = message
            session.commit()


def _run(model: type[Job], job_id: str, work: Callable[[Session, Job], None]) -> None:
    try:
        with Session(get_engine()) as session:
            job = session.get(model, uuid.UUID(job_id))
            # The dataset may be deleted meanwhile, or the task delivered twice.
            if job is not None and job.status == "processing":
                work(session, job)
    except DataError as error:
        _fail(model, job_id, str(error))
    except StaleDataError:
        logger.info("%s %s was deleted during processing", model.__name__, job_id)
    except SoftTimeLimitExceeded:
        _fail(model, job_id, "Обработка заняла слишком много времени. Уменьшите файл.")
    except MemoryError:
        _fail(model, job_id, "Не хватило памяти. Уменьшите файл.")
    except Exception:
        logger.exception("%s %s failed", model.__name__, job_id)
        _fail(model, job_id, "Внутренняя ошибка обработки. Подробности в журнале сервера.")


@celery_app.task
def analyse_dataset(version_id: str) -> None:
    _run(DatasetVersion, version_id, datasets.analyse)


@celery_app.task
def prepare_dataset(preparation_id: str) -> None:
    _run(PreprocessingConfig, preparation_id, datasets.run_preparation)


@task_failure.connect
def _on_lost_process(sender: Task, args: list[str], **_: object) -> None:
    """The process was killed, usually for using too much memory.

    Runs in the parent process, whose connections must not leak into new children.
    """
    model = {analyse_dataset.name: DatasetVersion, prepare_dataset.name: PreprocessingConfig}.get(
        sender.name
    )
    if model is not None:
        message = "Обработка прервана: скорее всего, не хватило памяти. Уменьшите файл."
        _fail(model, args[0], message)
        get_engine().dispose()


def start(task: Task, job: Job, session: Session) -> None:
    """Queue a job that is already committed."""
    try:
        task.delay(str(job.id))
    except task.OperationalError:
        logger.exception("The task queue is unavailable")
        job.status = "failed"
        job.error = "Очередь задач недоступна. Попробуйте позже."
        session.commit()
