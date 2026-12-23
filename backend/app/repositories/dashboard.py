"""Totals over the whole workspace of a user."""

import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Dataset, Model, Project, SavedModel, TrainingRun, Workspace

LATEST_RUNS = 5
LATEST_ERRORS = 3


def summary(session: Session, user_id: uuid.UUID) -> dict[str, Any]:
    projects = select(Project.id).join(Workspace).where(Workspace.owner_id == user_id)
    models = select(Model.id).where(Model.project_id.in_(projects))

    def count(table: type[Dataset] | type[SavedModel]) -> int:
        query = select(func.count()).select_from(table).where(table.project_id.in_(projects))
        return session.scalar(query) or 0

    runs, epochs, seconds = session.execute(
        select(
            func.count(),
            func.coalesce(func.sum(TrainingRun.epochs_done), 0),
            func.coalesce(func.sum(TrainingRun.seconds), 0),
        ).where(TrainingRun.model_id.in_(models))
    ).one()
    latest = (
        select(TrainingRun)
        .where(TrainingRun.model_id.in_(models))
        .order_by(TrainingRun.created_at.desc())
    )
    failed = latest.where(TrainingRun.status == "failed")
    return {
        "projects": session.scalar(select(func.count()).select_from(projects.subquery())),
        "datasets": count(Dataset),
        "saved_models": count(SavedModel),
        "runs": runs,
        "epochs": epochs,
        "seconds": seconds,
        "latest": list(session.scalars(latest.limit(LATEST_RUNS))),
        "failed": list(session.scalars(failed.limit(LATEST_ERRORS))),
    }
