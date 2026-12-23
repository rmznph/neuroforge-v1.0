"""Training runs. Queries for users are limited to their workspace."""

import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models import EpochMetrics, Model, Project, TrainingRun, Workspace


def _owned_by(user_id: uuid.UUID) -> Select[tuple[TrainingRun]]:
    return (
        select(TrainingRun)
        .join(Model, TrainingRun.model_id == Model.id)
        .join(Project)
        .join(Workspace)
        .where(Workspace.owner_id == user_id)
    )


def list_for_model(session: Session, user_id: uuid.UUID, model_id: uuid.UUID) -> list[TrainingRun]:
    query = _owned_by(user_id).where(TrainingRun.model_id == model_id)
    return list(session.scalars(query.order_by(TrainingRun.number.desc())))


def get_for_user(session: Session, user_id: uuid.UUID, run_id: uuid.UUID) -> TrainingRun | None:
    return session.scalar(_owned_by(user_id).where(TrainingRun.id == run_id))


def list_epochs(session: Session, run_id: uuid.UUID, after: int, limit: int) -> list[dict]:
    query = (
        select(EpochMetrics.result)
        .where(EpochMetrics.run_id == run_id, EpochMetrics.epoch > after)
        .order_by(EpochMetrics.epoch)
        .limit(limit)
    )
    return list(session.scalars(query))
