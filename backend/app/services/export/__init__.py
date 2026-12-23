"""Files that let a saved model work without NEUROFORGE."""

import io
import json
import zipfile
from pathlib import Path
from typing import Any

from app.core import storage
from app.models import SavedModel
from app.services.export.onnx import to_onnx
from app.services.inference import load_weights
from app.services.registry import saved_prefix
from neural_spec import Architecture

PACKAGE = Path(__file__).parent / "package"


def _json(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, indent=2).encode()


def _metadata(saved: SavedModel) -> dict[str, Any]:
    return {
        "format_version": 1,
        "id": str(saved.id),
        "name": saved.name,
        "version": saved.version,
        "description": saved.description,
        "task": saved.task,
        "engine": saved.engine,
        "created_at": saved.created_at.isoformat(),
        "run_id": saved.run_id and str(saved.run_id),
        "training": saved.training,
    }


def _package(saved: SavedModel) -> bytes:
    """A folder with everything needed for predictions, including the code."""
    is_torch = saved.engine == "pytorch"
    weights = "weights.pth" if is_torch else "weights.npz"
    network = "network_torch.py" if is_torch else "network_numpy.py"
    requirements = ["numpy>=2.0", *(["torch>=2.4"] if is_torch else [])]
    files = {
        "architecture.json": _json(saved.architecture),
        weights: export(saved, weights.partition(".")[2]),
        "preprocessing.json": _json(saved.transform),
        "metrics.json": _json(saved.metrics),
        "metadata.json": _json(_metadata(saved)),
        "requirements.txt": "\n".join([*requirements, ""]).encode(),
        "inference.py": (PACKAGE / "inference.py").read_bytes(),
        "network.py": (PACKAGE / network).read_bytes(),
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(f"exported_model/{name}", content)
    return buffer.getvalue()


def export(saved: SavedModel, file_format: str) -> bytes:
    match file_format:
        case "zip":
            return _package(saved)
        case "json":
            return _json(saved.architecture)
        case "npz" | "pth":
            folder = saved_prefix(saved.project_id, saved.id)
            return storage.load(f"{folder}weights.{file_format}")
        case "onnx":
            architecture = Architecture.model_validate(saved.architecture)
            outputs = [name for f in saved.transform["features"] for name in f["outputs"]]
            classes = saved.transform["target"]["classes"]
            return to_onnx(architecture, saved.task, load_weights(saved), outputs, classes)
    raise ValueError(f"Unknown format: {file_format}")
