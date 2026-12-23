import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import CurrentUser, SessionDep
from app.api.projects import get_project
from app.models import Model, ModelVersion
from app.repositories import models as repository
from app.schemas.model import (
    ArchitectureRequest,
    ModelCreate,
    ModelData,
    ModelResponse,
    ModelVersionResponse,
    VersionSummary,
)
from app.services import models as service
from app.services.datasets import delete_files
from neural_spec import Analysis, analyse

router = APIRouter(prefix="/models", tags=["models"])


def get_model(model_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Model:
    model = repository.get_for_user(session, user.id, model_id)
    if model is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Model not found")
    return model


ModelDep = Annotated[Model, Depends(get_model)]


def _preparation_not_found() -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, "Prepared data not found in this project")


@router.get("", response_model=list[ModelResponse])
def list_models(project_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Model]:
    return repository.list_for_project(session, user.id, project_id)


@router.post("", response_model=ModelResponse, status_code=status.HTTP_201_CREATED)
def create_model(body: ModelCreate, user: CurrentUser, session: SessionDep) -> Model:
    """Create a model with a small starter network as its first version."""
    project = get_project(body.project_id, user, session)
    try:
        return service.create(session, user.id, project, body.name, body)
    except service.PreparationNotFoundError:
        raise _preparation_not_found() from None


@router.get("/{model_id}", response_model=ModelResponse)
def read_model(model: ModelDep) -> Model:
    return model


@router.put("/{model_id}/data", response_model=ModelResponse)
def change_model_data(
    body: ModelData, model: ModelDep, user: CurrentUser, session: SessionDep
) -> Model:
    try:
        service.set_data(session, user.id, model, body)
    except service.PreparationNotFoundError:
        raise _preparation_not_found() from None
    session.commit()
    return model


@router.delete("/{model_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_model(model: ModelDep, session: SessionDep) -> None:
    prefix = service.model_prefix(model)
    session.delete(model)
    session.commit()
    delete_files(prefix)


@router.post("/{model_id}/validate")
def validate_model(body: ArchitectureRequest, model: ModelDep, session: SessionDep) -> Analysis:
    """Check an architecture, saved or not, and compute its sizes."""
    return analyse(body.architecture, model.task, service.model_data_shape(session, model))


@router.get("/{model_id}/versions", response_model=list[VersionSummary])
def list_versions(model: ModelDep, session: SessionDep) -> list[ModelVersion]:
    return repository.list_versions(session, model.id)


@router.post(
    "/{model_id}/versions", response_model=VersionSummary, status_code=status.HTTP_201_CREATED
)
def save_version(body: ArchitectureRequest, model: ModelDep, session: SessionDep) -> ModelVersion:
    """Save an architecture as a new version. Unfinished ones are allowed."""
    return service.save_version(session, model, body.architecture)


@router.get("/{model_id}/versions/{number}", response_model=ModelVersionResponse)
def read_version(number: int, model: ModelDep, session: SessionDep) -> ModelVersion:
    version = repository.get_version(session, model.id, number)
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    return version
