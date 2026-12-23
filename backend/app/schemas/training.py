import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from neural_spec import EpochResult, Task, TrainingConfig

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


class TrainingRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    model_id: uuid.UUID
    number: int
    version_number: int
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
    can_resume: bool
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class TrainingSubscription(BaseModel):
    """The first message of a WebSocket client: browsers cannot send headers there."""

    token: str
    # The last epoch the client already has.
    after: int = 0


class TrainingUpdate(BaseModel):
    run: TrainingRunResponse
    # Epochs since the previous message.
    epochs: list[EpochResult]
