import uuid

from fastapi import APIRouter

from app.api.deps import CurrentUser, SessionDep
from app.schemas.preparation import PreparedDataResponse
from app.services import models as service

router = APIRouter(prefix="/preparations", tags=["datasets"])


@router.get("")
def list_prepared_data(
    project_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> list[PreparedDataResponse]:
    """Prepared data of a project that a model can be built for."""
    return service.list_prepared_data(session, user.id, project_id)
