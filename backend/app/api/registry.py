import uuid
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.deps import CurrentUser, SessionDep
from app.api.training import get_run
from app.models import SavedModel
from app.repositories import registry as repository
from app.schemas.registry import (
    ExportFormat,
    SavedModelCreate,
    SavedModelResponse,
    SavedModelSummary,
    SavedModelUpdate,
)
from app.services import registry as service
from app.services.datasets import delete_files
from app.services.export import export

router = APIRouter(prefix="/registry/models", tags=["registry"])

MEDIA_TYPES = {"zip": "application/zip", "json": "application/json"}


def get_saved_model(model_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> SavedModel:
    saved = repository.get_for_user(session, user.id, model_id)
    if saved is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Saved model not found")
    return saved


SavedModelDep = Annotated[SavedModel, Depends(get_saved_model)]


@router.get("", response_model=list[SavedModelSummary])
def list_saved_models(
    project_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> list[SavedModel]:
    return repository.list_for_project(session, user.id, project_id)


@router.post("", response_model=SavedModelResponse, status_code=status.HTTP_201_CREATED)
def save_model(body: SavedModelCreate, user: CurrentUser, session: SessionDep) -> SavedModel:
    """Keep the network of a finished run. An existing name gets the next version."""
    run = get_run(body.run_id, user, session)
    try:
        return service.save_run(session, run, body.name, body.description)
    except service.RegistryError as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None


@router.get("/{model_id}", response_model=SavedModelResponse)
def read_saved_model(saved: SavedModelDep) -> SavedModel:
    return saved


@router.patch("/{model_id}", response_model=SavedModelResponse)
def update_saved_model(
    body: SavedModelUpdate, saved: SavedModelDep, session: SessionDep
) -> SavedModel:
    changes = body.model_dump(exclude_unset=True)
    if "name" in changes:
        try:
            service.rename(session, saved, changes["name"])
        except service.RegistryError as error:
            raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from None
    if "description" in changes:
        saved.description = changes["description"]
    session.commit()
    session.refresh(saved)
    return saved


@router.delete("/{model_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_model(saved: SavedModelDep, session: SessionDep) -> None:
    prefix = service.saved_prefix(saved.project_id, saved.id)
    session.delete(saved)
    session.commit()
    delete_files(prefix)


@router.get("/{model_id}/export", response_class=Response)
def export_model(saved: SavedModelDep, format: ExportFormat = "zip") -> Response:
    """Download a complete package, or only the weights or the architecture."""
    if format not in saved.formats:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Этот формат есть только у моделей, обученных на PyTorch."
        )
    filename = f"{saved.name} v{saved.version}.{format}"
    return Response(
        export(saved, format),
        media_type=MEDIA_TYPES.get(format, "application/octet-stream"),
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}"},
    )
