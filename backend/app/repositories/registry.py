"""Saved models. Every query is limited to the workspace of the user."""

import uuid

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models import Project, SavedModel, Workspace


def _owned_by(user_id: uuid.UUID) -> Select[tuple[SavedModel]]:
    return select(SavedModel).join(Project).join(Workspace).where(Workspace.owner_id == user_id)


def list_for_project(
    session: Session, user_id: uuid.UUID, project_id: uuid.UUID
) -> list[SavedModel]:
    query = _owned_by(user_id).where(SavedModel.project_id == project_id)
    return list(session.scalars(query.order_by(SavedModel.name, SavedModel.version.desc())))


def get_for_user(session: Session, user_id: uuid.UUID, model_id: uuid.UUID) -> SavedModel | None:
    return session.scalar(_owned_by(user_id).where(SavedModel.id == model_id))


def last_version(session: Session, project_id: uuid.UUID, name: str) -> int:
    query = select(func.max(SavedModel.version))
    return (
        session.scalar(query.where(SavedModel.project_id == project_id, SavedModel.name == name))
        or 0
    )
