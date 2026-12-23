"""Uploading, analysing and preparing datasets."""

import hashlib
import io
import logging
import uuid
from pathlib import PurePath
from typing import BinaryIO

import numpy as np
from sqlalchemy.orm import Session

from app.core import storage
from app.core.config import get_settings
from app.models import Dataset, DatasetVersion, PreprocessingConfig, Project
from app.schemas.preparation import PreparationConfig
from app.services.data import DataError
from app.services.data.preprocessing import prepare
from app.services.data.profiling import preview_table, profile_table
from app.services.data.reading import READERS, check_signature, read_table

logger = logging.getLogger(__name__)


class FileTooLargeError(Exception):
    pass


def project_prefix(project_id: uuid.UUID) -> str:
    return f"projects/{project_id}/"


def dataset_prefix(dataset: Dataset) -> str:
    return f"{project_prefix(dataset.project_id)}datasets/{dataset.id}/"


def delete_files(prefix: str) -> None:
    """Called after the rows are gone, so a storage failure only leaves unused files."""
    try:
        storage.delete_prefix(prefix)
    except Exception:
        logger.exception("Could not delete files under %s", prefix)


def check_upload(filename: str, file: BinaryIO, max_mb: int) -> tuple[PurePath, str, int]:
    """Return the name, the format and the size of a table that is safe to read."""
    path = PurePath(filename.replace("\\", "/").replace("\x00", ""))
    file_format = path.suffix.lower().removeprefix(".")
    if file_format not in READERS:
        raise DataError("Поддерживаются файлы CSV, TSV, XLSX, JSON и NPZ.")
    size = file.seek(0, io.SEEK_END)
    if size > max_mb * 1024 * 1024:
        raise FileTooLargeError
    file.seek(0)
    check_signature(file_format, file.read(4096))
    file.seek(0)
    return path, file_format, size


def create(session: Session, project: Project, filename: str, file: BinaryIO) -> Dataset:
    """Store an uploaded file. The caller starts the analysis."""
    path, file_format, size = check_upload(filename, file, get_settings().max_upload_mb)
    sha256 = hashlib.file_digest(file, "sha256").hexdigest()
    file.seek(0)

    dataset = Dataset(id=uuid.uuid4(), project_id=project.id, name=path.stem[:100])
    key = f"{dataset_prefix(dataset)}v1/original.{file_format}"
    dataset.versions = [
        DatasetVersion(
            filename=path.name[-255:],
            format=file_format,
            size_bytes=size,
            sha256=sha256,
            storage_key=key,
        )
    ]
    storage.save(key, file)
    session.add(dataset)
    session.commit()
    return dataset


def _load_table(version: DatasetVersion):
    content = storage.load(version.storage_key)
    if hashlib.sha256(content).hexdigest() != version.sha256:
        raise DataError("Файл в хранилище повреждён. Загрузите его заново.")
    return read_table(content, version.format)


def analyse(session: Session, version: DatasetVersion) -> None:
    frame = _load_table(version)
    version.row_count, version.column_count = frame.shape
    version.profile = profile_table(frame)
    version.preview = preview_table(frame)
    version.status = "ready"
    session.commit()


def run_preparation(session: Session, preparation: PreprocessingConfig) -> None:
    version = session.get_one(DatasetVersion, preparation.dataset_version_id)
    result = prepare(_load_table(version), PreparationConfig.model_validate(preparation.config))

    buffer = io.BytesIO()
    np.savez_compressed(buffer, **result.arrays)
    buffer.seek(0)
    folder = version.storage_key.rpartition("/")[0]
    preparation.storage_key = f"{folder}/prepared/{preparation.id}.npz"
    storage.save(preparation.storage_key, buffer)

    preparation.transform = result.transform
    preparation.report = result.report
    preparation.status = "ready"
    session.commit()
