import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.schemas.project import Description
from app.schemas.training import Engine
from app.schemas.user import Name
from neural_spec import Architecture, Snapshot, Task, TrainingConfig

ExportFormat = Literal["zip", "onnx", "npz", "pth", "json"]
Cell = (
    Annotated[float, Field(allow_inf_nan=False)]
    | Annotated[str, StringConstraints(max_length=1000)]
)


class SavedModelCreate(BaseModel):
    run_id: uuid.UUID
    # A name that is already taken gives the next version of that model.
    name: Name
    description: Description = ""


class SavedModelUpdate(BaseModel):
    """Omitted fields keep their value."""

    # Renames all versions.
    name: Name = ""
    description: Description = ""


class TrainingSummary(BaseModel):
    version_number: int
    data: dict[str, Any]
    config: TrainingConfig
    environment: dict[str, Any] | None
    epochs_done: int
    seconds: float


class SavedModelSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    run_id: uuid.UUID | None
    name: str
    version: int
    description: str
    task: Task
    engine: Engine
    metrics: dict[str, dict[str, float | None]]
    created_at: datetime


class SavedModelResponse(SavedModelSummary):
    architecture: Architecture
    transform: dict[str, Any]
    training: TrainingSummary
    formats: list[ExportFormat]


class PredictionRequest(BaseModel):
    # Values by the names of the original columns. A missing value is filled as in training.
    rows: list[dict[str, Cell | None]] = Field(min_length=1, max_length=1000)
    # Also show how the signal of the first usable row goes through the network.
    trace: bool = False


class Prediction(BaseModel):
    """Classification gives a class, regression gives a value, an unusable row gives an error."""

    predicted_class: str | None = Field(default=None, serialization_alias="class")
    confidence: float | None = None
    probabilities: dict[str, float] | None = None
    value: float | None = None
    error: str | None = None


class PredictionResponse(BaseModel):
    model_id: uuid.UUID
    predictions: list[Prediction]
    warnings: list[str]
    inference_time_ms: float
    network: Snapshot | None = None


class FilePredictionResponse(BaseModel):
    model_id: uuid.UUID
    rows: int
    failed: int
    warnings: list[str]
    # Only if the file has the target column.
    metrics: dict[str, float | None] | None
    columns: list[str]
    # The first rows of the result.
    preview: list[list[float | str | None]]
    csv: str
    inference_time_ms: float
