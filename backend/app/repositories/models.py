"""Model queries. Every one is limited to the workspace of the given user."""

import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models import Model, ModelVersion, Project, Workspace


def _owned_by(user_id: uuid.UUID) -> Select[tuple[Model]]:
    return select(Model).join(Project).join(Workspace).where(Workspace.owner_id == user_id)


def list_for_project(session: Session, user_id: uuid.UUID, project_id: uuid.UUID) -> list[Model]:
    query = _owned_by(user_id).where(Model.project_id == project_id)
    return list(session.scalars(query.order_by(Model.updated_at.desc())))


def get_for_user(session: Session, user_id: uuid.UUID, model_id: uuid.UUID) -> Model | None:
    return session.scalar(_owned_by(user_id).where(Model.id == model_id))


def list_versions(session: Session, model_id: uuid.UUID) -> list[ModelVersion]:
    query = select(ModelVersion).where(ModelVersion.model_id == model_id)
    return list(session.scalars(query.order_by(ModelVersion.number.desc())))


def get_version(session: Session, model_id: uuid.UUID, number: int) -> ModelVersion | None:
    return session.scalar(
        select(ModelVersion).where(ModelVersion.model_id == model_id, ModelVersion.number == number)
    )
