import uuid
from datetime import datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, model_validator

from app.schemas.user import Name
from neural_spec import Architecture, Task


class ModelData(BaseModel):
    """Either prepared data, which defines the task, or the task alone."""

    preparation_id: uuid.UUID | None = None
    task: Task | None = None

    @model_validator(mode="after")
    def check_choice(self) -> Self:
        if (self.preparation_id is None) == (self.task is None):
            raise ValueError("Give either preparation_id or task")
        return self


class ModelCreate(ModelData):
    project_id: uuid.UUID
    name: Name


class ArchitectureRequest(BaseModel):
    architecture: Architecture


class ModelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    task: Task
    preparation_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class VersionSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    number: int
    created_at: datetime


class ModelVersionResponse(VersionSummary):
    architecture: Architecture
