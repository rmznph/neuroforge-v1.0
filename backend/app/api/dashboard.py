from typing import Any

from fastapi import APIRouter

from app.api.deps import CurrentUser, SessionDep
from app.repositories import dashboard as repository
from app.schemas.training import DashboardResponse

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardResponse)
def read_dashboard(user: CurrentUser, session: SessionDep) -> dict[str, Any]:
    """Totals and the latest runs for the home page."""
    return repository.summary(session, user.id)
