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


def list_for_project(
    session: Session, user_id: uuid.UUID, project_id: uuid.UUID
) -> list[TrainingRun]:
    query = _owned_by(user_id).where(Model.project_id == project_id)
    return list(session.scalars(query.order_by(TrainingRun.created_at.desc())))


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


def list_history(session: Session, run: TrainingRun, points: int) -> list[dict]:
    """About `points` epochs spread evenly over the run, always with the first and the last."""
    step = -(-run.epochs_done // points) or 1
    query = (
        select(EpochMetrics.result)
        .where(EpochMetrics.run_id == run.id)
        .where(((EpochMetrics.epoch - 1) % step == 0) | (EpochMetrics.epoch == run.epochs_done))
        .order_by(EpochMetrics.epoch)
    )
    return list(session.scalars(query))
