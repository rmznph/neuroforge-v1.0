import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.preparation import Status


class VersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    number: int
    status: Status
    error: str | None
    filename: str
    format: str
    size_bytes: int
    row_count: int | None
    column_count: int | None


class DatasetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    created_at: datetime
    version: VersionResponse = Field(validation_alias="latest")


class PreviewResponse(BaseModel):
    """Contents of a processed dataset: statistics and the first rows."""

    profile: dict[str, Any]
    preview: dict[str, Any]
