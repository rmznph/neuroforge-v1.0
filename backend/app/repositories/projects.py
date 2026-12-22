"""Project queries. Every one is limited to the workspace of the given user."""

import uuid

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.models import Project, Workspace


def _owned_by(user_id: uuid.UUID) -> Select[tuple[Project]]:
    return select(Project).join(Workspace).where(Workspace.owner_id == user_id)


def list_for_user(session: Session, user_id: uuid.UUID) -> list[Project]:
    return list(session.scalars(_owned_by(user_id).order_by(Project.updated_at.desc())))


def get_for_user(session: Session, user_id: uuid.UUID, project_id: uuid.UUID) -> Project | None:
    return session.scalar(_owned_by(user_id).where(Project.id == project_id))


def create_for_user(session: Session, user_id: uuid.UUID, name: str, description: str) -> Project:
    workspace_id = session.scalars(select(Workspace.id).where(Workspace.owner_id == user_id)).one()
    project = Project(workspace_id=workspace_id, name=name, description=description)
    session.add(project)
    return project
