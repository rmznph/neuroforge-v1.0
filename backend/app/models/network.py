import uuid
from typing import Any

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, IdMixin, TimestampMixin


class Model(IdMixin, TimestampMixin, Base):
    """A network the user designs. Its architecture is stored in versions."""

    __tablename__ = "models"

    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    task: Mapped[str] = mapped_column(String(20))
    # Prepared data that the input and the output are checked against.
    preparation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("preprocessing_configs.id", ondelete="SET NULL"), index=True
    )


class ModelVersion(IdMixin, TimestampMixin, Base):
    """A saved architecture. It never changes, so experiments can refer to it."""

    __tablename__ = "model_versions"
    __table_args__ = (UniqueConstraint("model_id", "number"),)

    model_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("models.id", ondelete="CASCADE"))
    number: Mapped[int]
    architecture: Mapped[dict[str, Any]] = mapped_column(JSONB)
