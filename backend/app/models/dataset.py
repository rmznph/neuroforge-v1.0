import uuid
from typing import Any

from sqlalchemy import BigInteger, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, IdMixin, TimestampMixin


class JobMixin:
    """Result of a background job: processing, ready or failed."""

    status: Mapped[str] = mapped_column(String(20), default="processing")
    error: Mapped[str | None] = mapped_column(Text)


class Dataset(IdMixin, TimestampMixin, Base):
    __tablename__ = "datasets"

    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    versions: Mapped[list["DatasetVersion"]] = relationship(
        order_by="DatasetVersion.number", passive_deletes="all", lazy="selectin"
    )

    @property
    def latest(self) -> "DatasetVersion":
        return self.versions[-1]


class DatasetVersion(IdMixin, TimestampMixin, JobMixin, Base):
    """An uploaded file. It never changes, so experiments can refer to it."""

    __tablename__ = "dataset_versions"
    __table_args__ = (UniqueConstraint("dataset_id", "number"),)

    dataset_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("datasets.id", ondelete="CASCADE"))
    number: Mapped[int] = mapped_column(default=1)
    filename: Mapped[str] = mapped_column(String(255))
    format: Mapped[str] = mapped_column(String(10))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(String(64))
    storage_key: Mapped[str] = mapped_column(String(500))
    row_count: Mapped[int | None]
    column_count: Mapped[int | None]
    profile: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), deferred=True)
    preview: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), deferred=True)


class PreprocessingConfig(IdMixin, TimestampMixin, JobMixin, Base):
    """How a dataset version was prepared, and what came out of it."""

    __tablename__ = "preprocessing_configs"

    dataset_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("dataset_versions.id", ondelete="CASCADE"), index=True
    )
    config: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # Fitted transform, needed to prepare new data for predictions.
    transform: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB(none_as_null=True), deferred=True
    )
    report: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    storage_key: Mapped[str | None] = mapped_column(String(500))
