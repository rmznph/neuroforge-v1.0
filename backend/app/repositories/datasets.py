"""Dataset queries. Every one is limited to the workspace of the given user."""

import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models import Dataset, PreprocessingConfig, Project, Workspace


def _owned_by(user_id: uuid.UUID) -> Select[tuple[Dataset]]:
    return select(Dataset).join(Project).join(Workspace).where(Workspace.owner_id == user_id)


def list_for_project(session: Session, user_id: uuid.UUID, project_id: uuid.UUID) -> list[Dataset]:
    query = _owned_by(user_id).where(Dataset.project_id == project_id)
    return list(session.scalars(query.order_by(Dataset.created_at.desc())))


def get_for_user(session: Session, user_id: uuid.UUID, dataset_id: uuid.UUID) -> Dataset | None:
    return session.scalar(_owned_by(user_id).where(Dataset.id == dataset_id))


def list_preparations(session: Session, version_id: uuid.UUID) -> list[PreprocessingConfig]:
    query = select(PreprocessingConfig).where(PreprocessingConfig.dataset_version_id == version_id)
    return list(session.scalars(query.order_by(PreprocessingConfig.created_at.desc())))
