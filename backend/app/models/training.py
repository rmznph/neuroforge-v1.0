import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, IdMixin, TimestampMixin
from app.models.network import Model, ModelVersion


class TrainingRun(IdMixin, TimestampMixin, Base):
    """One training of one version of a model.

    Statuses: queued, running, paused, completed, stopped, failed.
    """

    __tablename__ = "training_runs"
    __table_args__ = (UniqueConstraint("model_id", "number"),)

    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id", ondelete="CASCADE"))
    number: Mapped[int]
    model_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("model_versions.id", ondelete="CASCADE"), index=True
    )
    # Results outlive the data they came from. `data` keeps its description.
    preparation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("preprocessing_configs.id", ondelete="SET NULL"), index=True
    )
    data: Mapped[dict[str, Any]] = mapped_column(JSONB)
    task: Mapped[str] = mapped_column(String(20))
    engine: Mapped[str] = mapped_column(String(20))
    device: Mapped[str] = mapped_column(String(10))
    config: Mapped[dict[str, Any]] = mapped_column(JSONB)

    # Given by the user, both may be empty.
    name: Mapped[str] = mapped_column(String(100), server_default="")
    note: Mapped[str] = mapped_column(Text, server_default="")

    status: Mapped[str] = mapped_column(String(20), default="queued")
    # What the user asked a running worker to do between epochs: pause or stop.
    command: Mapped[str | None] = mapped_column(String(10))
    error: Mapped[str | None] = mapped_column(Text)
    epochs_done: Mapped[int] = mapped_column(default=0)
    seconds: Mapped[float] = mapped_column(default=0)
    # Versions of the libraries and the device that was really used.
    environment: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # Quality of the saved weights by split. Curves and tables are in the report file.
    metrics: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    # Snapshot from neural_spec after the last reported epoch. Lists of runs do not need it.
    network: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), deferred=True)
    # Snapshots of some epochs with their numbers, to watch the training again.
    frames: Mapped[list[dict[str, Any]] | None] = mapped_column(
        JSONB(none_as_null=True), deferred=True
    )
    # The epoch of the saved checkpoint, None if there is none.
    checkpoint_epoch: Mapped[int | None]
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    version: Mapped[ModelVersion] = relationship(lazy="joined")
    model: Mapped[Model] = relationship(lazy="joined")

    @property
    def version_number(self) -> int:
        return self.version.number

    @property
    def project_id(self) -> uuid.UUID:
        return self.model.project_id

    @property
    def model_name(self) -> str:
        return self.model.name

    @property
    def can_resume(self) -> bool:
        return self.status == "paused" or (
            self.status == "failed" and self.checkpoint_epoch is not None
        )


class EpochMetrics(Base):
    __tablename__ = "epoch_metrics"

    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("training_runs.id", ondelete="CASCADE"), primary_key=True
    )
    epoch: Mapped[int] = mapped_column(primary_key=True)
    # EpochResult from neural_spec.
    result: Mapped[dict[str, Any]] = mapped_column(JSONB)
