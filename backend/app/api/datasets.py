import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, status

from app.api.deps import CurrentUser, SessionDep
from app.api.projects import get_project
from app.models import Dataset, PreprocessingConfig
from app.repositories import datasets as repository
from app.schemas.dataset import DatasetResponse, PreviewResponse
from app.schemas.preparation import PreparationConfig, PreparationResponse, ValidationResponse
from app.services import datasets as service
from app.services.data import DataError
from app.services.data.validation import check_config
from app.workers import tasks

router = APIRouter(prefix="/datasets", tags=["datasets"])


def get_dataset(dataset_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Dataset:
    dataset = repository.get_for_user(session, user.id, dataset_id)
    if dataset is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Dataset not found")
    return dataset


DatasetDep = Annotated[Dataset, Depends(get_dataset)]


def get_ready_dataset(dataset: DatasetDep) -> Dataset:
    if dataset.latest.status != "ready":
        raise HTTPException(status.HTTP_409_CONFLICT, "Dataset is not processed")
    return dataset


ReadyDatasetDep = Annotated[Dataset, Depends(get_ready_dataset)]


@router.get("", response_model=list[DatasetResponse])
def list_datasets(project_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Dataset]:
    return repository.list_for_project(session, user.id, project_id)


@router.post("", response_model=DatasetResponse, status_code=status.HTTP_202_ACCEPTED)
def upload_dataset(
    project_id: Annotated[uuid.UUID, Form()],
    file: UploadFile,
    user: CurrentUser,
    session: SessionDep,
) -> Dataset:
    """Store a file and start its analysis in the background."""
    project = get_project(project_id, user, session)
    try:
        dataset = service.create(session, project, file.filename or "", file.file)
    except service.FileTooLargeError:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "File is too large") from None
    except DataError as error:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, str(error)) from None
    tasks.start(tasks.analyse_dataset, dataset.latest, session)
    return dataset


@router.get("/{dataset_id}", response_model=DatasetResponse)
def read_dataset(dataset: DatasetDep) -> Dataset:
    return dataset


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(dataset: DatasetDep, session: SessionDep) -> None:
    prefix = service.dataset_prefix(dataset)
    session.delete(dataset)
    session.commit()
    service.delete_files(prefix)


@router.get("/{dataset_id}/preview")
def preview_dataset(dataset: ReadyDatasetDep) -> PreviewResponse:
    return PreviewResponse(
        profile=dataset.latest.profile or {}, preview=dataset.latest.preview or {}
    )


@router.post("/{dataset_id}/validate")
def validate_dataset(config: PreparationConfig, dataset: ReadyDatasetDep) -> ValidationResponse:
    """Check a preprocessing configuration without running it."""
    return ValidationResponse(issues=check_config(config, dataset.latest.profile or {}))


@router.get("/{dataset_id}/preparations", response_model=list[PreparationResponse])
def list_preparations(dataset: DatasetDep, session: SessionDep) -> list[PreprocessingConfig]:
    return repository.list_preparations(session, dataset.latest.id)


@router.post(
    "/{dataset_id}/preparations",
    response_model=PreparationResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def create_preparation(
    config: PreparationConfig, dataset: ReadyDatasetDep, session: SessionDep
) -> PreprocessingConfig:
    """Start the preprocessing in the background."""
    issues = check_config(config, dataset.latest.profile or {})
    if any(issue.severity == "error" for issue in issues):
        raise HTTPException(
            status.HTTP_409_CONFLICT, [issue.model_dump(mode="json") for issue in issues]
        )
    preparation = PreprocessingConfig(
        dataset_version_id=dataset.latest.id, config=config.model_dump(mode="json")
    )
    session.add(preparation)
    session.commit()
    tasks.start(tasks.prepare_dataset, preparation, session)
    return preparation
