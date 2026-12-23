"""Trained networks kept for predictions and export."""

import io
import uuid

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core import storage
from app.models import PreprocessingConfig, Project, SavedModel, TrainingRun
from app.repositories import registry as repository
from app.services.datasets import project_prefix
from app.services.training import run_prefix


class RegistryError(Exception):
    """The message is shown to the user."""


def saved_prefix(project_id: uuid.UUID, model_id: uuid.UUID) -> str:
    return f"{project_prefix(project_id)}registry/{model_id}/"


def _lock(session: Session, project_id: uuid.UUID) -> None:
    """Names and versions within a project change one at a time."""
    session.get_one(Project, project_id, with_for_update=True, populate_existing=True)


def save_run(session: Session, run: TrainingRun, name: str, description: str) -> SavedModel:
    """Copy the results of a run. A name that is already taken gets the next version."""
    if run.status not in {"completed", "stopped"} or run.metrics is None:
        raise RegistryError("Сохранить можно только сеть, обучение которой закончено.")
    if run.preparation_id is None:
        raise RegistryError("Данные этого запуска удалены, без них сеть не сможет предсказывать.")
    preparation = session.get_one(PreprocessingConfig, run.preparation_id)

    saved = SavedModel(
        id=uuid.uuid4(),
        project_id=run.project_id,
        run_id=run.id,
        name=name,
        description=description,
        task=run.task,
        engine=run.engine,
        architecture=run.version.architecture,
        transform=preparation.transform,
        metrics=run.metrics,
        training={
            "version_number": run.version_number,
            "data": run.data,
            "config": run.config,
            "environment": run.environment,
            "epochs_done": run.epochs_done,
            "seconds": run.seconds,
        },
    )
    source, target = run_prefix(run.model, run.id), saved_prefix(run.project_id, saved.id)
    names = ["weights.npz", *(["weights.pth"] if run.engine == "pytorch" else [])]
    for file in names:
        storage.save(target + file, io.BytesIO(storage.load(source + file)))

    _lock(session, run.project_id)
    saved.version = repository.last_version(session, run.project_id, name) + 1
    session.add(saved)
    session.commit()
    return saved


def rename(session: Session, saved: SavedModel, name: str) -> None:
    """Give a new name to all versions of a model."""
    if name == saved.name:
        return
    _lock(session, saved.project_id)
    if repository.last_version(session, saved.project_id, name):
        raise RegistryError("Модель с таким названием уже есть.")
    session.execute(
        update(SavedModel)
        .where(SavedModel.project_id == saved.project_id, SavedModel.name == saved.name)
        .values(name=name)
    )
