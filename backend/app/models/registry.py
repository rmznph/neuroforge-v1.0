import uuid
from typing import Any

from sqlalchemy import ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, IdMixin, TimestampMixin


class SavedModel(IdMixin, TimestampMixin, Base):
    """A trained network that is ready for predictions.

    It is a complete copy: it works even if the run and the data are deleted.
    """

    __tablename__ = "saved_models"
    __table_args__ = (UniqueConstraint("project_id", "name", "version"),)

    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("training_runs.id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    version: Mapped[int]
    description: Mapped[str] = mapped_column(Text, server_default="")
    task: Mapped[str] = mapped_column(String(20))
    engine: Mapped[str] = mapped_column(String(20))
    architecture: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # Fitted preprocessing, see `services.data.preprocessing`.
    transform: Mapped[dict[str, Any]] = mapped_column(JSONB)
    metrics: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # Settings, data and environment of the training.
    training: Mapped[dict[str, Any]] = mapped_column(JSONB)

    @property
    def formats(self) -> list[str]:
        """What the model can be exported to."""
        return ["zip", "onnx", "npz", *(["pth"] if self.engine == "pytorch" else []), "json"]
