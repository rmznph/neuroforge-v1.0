import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from neural_spec import Architecture, EpochResult, Snapshot, Task, TrainingConfig

Engine = Literal["numpy", "pytorch"]
Device = Literal["auto", "cpu", "cuda"]
Status = Literal["queued", "running", "paused", "completed", "stopped", "failed"]


class TrainingRunCreate(BaseModel):
    model_id: uuid.UUID
    version_number: int
    engine: Engine
    # NumPy always works on the processor.
    device: Device = "auto"
    config: TrainingConfig


class TrainingRunUpdate(BaseModel):
    """Omitted fields keep their value."""

    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)] = ""


class TrainingRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    model_id: uuid.UUID
    number: int
    version_number: int
    model_name: str
    name: str
    note: str
    # None if the data is deleted.
    preparation_id: uuid.UUID | None
    data: dict[str, Any]
    task: Task
    engine: Engine
    device: Device
    config: TrainingConfig
    status: Status
    command: Literal["pause", "stop"] | None
    error: str | None
    epochs_done: int
    seconds: float
    environment: dict[str, Any] | None
    # By split and by name, for example metrics["test"]["accuracy"].
    metrics: dict[str, dict[str, float | None]] | None
    can_resume: bool
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class DashboardResponse(BaseModel):
    projects: int
    datasets: int
    runs: int
    saved_models: int
    # Totals of all runs that still exist.
    epochs: int
    seconds: float
    latest: list[TrainingRunResponse]
    failed: list[TrainingRunResponse]


class TrainingSubscription(BaseModel):
    """The first message of a WebSocket client: browsers cannot send headers there."""

    token: str
    # The last epoch the client already has.
    after: int = 0


class TrainingUpdate(BaseModel):
    run: TrainingRunResponse
    # Epochs since the previous message.
    epochs: list[EpochResult]
    # A picture of the network now. None before the first epoch.
    network: Snapshot | None


class Frame(Snapshot):
    epoch: int


class HistoryPoint(BaseModel):
    epoch: int
    train_loss: float
    validation_loss: float | None
    train_accuracy: float | None
    validation_accuracy: float | None


class ComparedRun(BaseModel):
    run: TrainingRunResponse
    architecture: Architecture
    # Long runs are thinned out.
    history: list[HistoryPoint]
