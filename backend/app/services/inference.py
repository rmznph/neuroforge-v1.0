"""Predictions of saved models on new data."""

import io
import time
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import numpy as np
import pandas as pd

from app.core import storage
from app.models import SavedModel
from app.schemas.registry import Prediction
from app.services.data import DataError
from app.services.data.preprocessing import apply_features, as_text
from app.services.data.reading import number_to_text
from app.services.metrics import classification, regression
from app.services.registry import saved_prefix
from neural_core import Network
from neural_spec import Architecture, Snapshot, layer_chain, take_snapshot

MAX_FILE_MB = 10
MAX_FILE_ROWS = 100_000
PREVIEW_ROWS = 100
# Files with more classes get only the answer and its confidence.
MAX_CLASS_COLUMNS = 20


@dataclass(frozen=True)
class Result:
    # Raw output of the network for the usable rows.
    output: np.ndarray
    # Numbers of those rows in the table.
    rows: np.ndarray
    # Messages by the numbers of the other rows.
    errors: dict[int, str]
    warnings: list[str]
    milliseconds: float
    snapshot: Snapshot | None = None


@lru_cache(maxsize=8)
def _load_weights(key: str) -> dict[str, np.ndarray]:
    """Weights of a saved model never change, so the latest ones are kept in memory."""
    with np.load(io.BytesIO(storage.load(key)), allow_pickle=False) as file:
        return dict(file)


def load_weights(saved: SavedModel) -> dict[str, np.ndarray]:
    return _load_weights(f"{saved_prefix(saved.project_id, saved.id)}weights.npz")


def _to_matrix(
    frame: pd.DataFrame, features: list[dict[str, Any]]
) -> tuple[np.ndarray, np.ndarray, dict[int, str], list[str]]:
    """Prepare the usable rows in the same way as the training data."""
    absent = [f"«{f['name']}»" for f in features if f["name"] not in frame.columns]
    if absent:
        raise DataError(f"В данных нет столбцов: {', '.join(absent[:10])}.")

    errors: dict[int, str] = {}
    columns = {}
    for feature in features:
        name = feature["name"]
        column = frame[name]
        if feature["kind"] == "numeric":
            # One bad value turns the whole column of a file into text, decimal commas included.
            values = column.map(lambda v: v.replace(",", ".") if isinstance(v, str) else v)
            numbers = pd.to_numeric(values, errors="coerce").replace([np.inf, -np.inf], np.nan)
            for row in np.flatnonzero(numbers.isna() & column.notna()):
                errors.setdefault(int(row), f"В столбце «{name}» должно быть число.")
            column = numbers
        else:
            # Numbers from JSON are written in the same way as the names of categories.
            column = column.astype("object").map(
                lambda v: number_to_text(v) if isinstance(v, int | float) else v,
                na_action="ignore",
            )
        if feature["fill"] is None:
            for row in np.flatnonzero(column.isna()):
                errors.setdefault(int(row), f"Не заполнен столбец «{name}».")
        columns[name] = column

    rows = np.setdiff1d(np.arange(len(frame)), list(errors))
    matrix, unknown = apply_features(pd.DataFrame(columns).iloc[rows], features)
    warnings = [
        f"В столбце «{name}» есть значения, которых не было при обучении (строк: {count}). "
        "Ответы для них менее надёжны."
        for name, count in unknown.items()
    ]
    return matrix, rows, errors, warnings


def predict(saved: SavedModel, frame: pd.DataFrame, trace: bool = False) -> Result:
    weights = load_weights(saved)
    started = time.perf_counter()
    matrix, rows, errors, warnings = _to_matrix(frame, saved.transform["features"])
    # A network remembers the last batch, so parallel requests must not share one.
    architecture = Architecture.model_validate(saved.architecture)
    network = Network(architecture, saved.task)
    network.load_weights(weights)
    output = network.output(matrix) if len(rows) else np.zeros((0, 1))
    milliseconds = (time.perf_counter() - started) * 1000
    snapshot = None
    if trace and len(rows):
        chain = layer_chain(architecture, saved.task)
        signal = {chain[0].id: matrix[0], **network.trace(matrix[0])}
        snapshot = take_snapshot(chain, network.views, signal)
    return Result(output, rows, errors, warnings, round(milliseconds, 3), snapshot)


def _probabilities(output: np.ndarray) -> np.ndarray:
    if output.shape[1] == 1:
        output = np.hstack([np.zeros_like(output), output])
    shifted = np.exp(output - output.max(axis=1, keepdims=True))
    return shifted / shifted.sum(axis=1, keepdims=True)


def to_predictions(saved: SavedModel, result: Result, count: int) -> list[Prediction]:
    predictions = [Prediction(error=result.errors.get(row)) for row in range(count)]
    if saved.task == "regression":
        for row, value in zip(result.rows, result.output[:, 0], strict=True):
            predictions[row] = Prediction(value=float(value))
        return predictions
    classes = saved.transform["target"]["classes"]
    for row, shares in zip(result.rows, _probabilities(result.output), strict=True):
        best = int(shares.argmax())
        predictions[row] = Prediction(
            predicted_class=classes[best],
            confidence=float(shares[best]),
            probabilities=dict(zip(classes, shares.tolist(), strict=True)),
        )
    return predictions


def _new_columns(saved: SavedModel, result: Result, frame: pd.DataFrame) -> pd.DataFrame:
    """The answers as columns, aligned with the rows of the table."""
    if saved.task == "regression":
        answers = {"Ответ сети": result.output[:, 0]}
    else:
        classes = saved.transform["target"]["classes"]
        shares = _probabilities(result.output) if len(result.rows) else np.zeros((0, len(classes)))
        answers = {
            "Ответ сети": np.array(classes, dtype=object)[shares.argmax(axis=1)],
            "Уверенность": shares.max(axis=1),
        }
        if len(classes) <= MAX_CLASS_COLUMNS:
            answers |= {f"Вероятность {name}": shares[:, i] for i, name in enumerate(classes)}
    if result.errors:
        table = pd.DataFrame(answers, index=result.rows).reindex(range(len(frame)))
        table.insert(1, "Почему нет ответа", pd.Series(result.errors))
    else:
        table = pd.DataFrame(answers)
    return table


def _measure(
    saved: SavedModel, result: Result, frame: pd.DataFrame
) -> dict[str, float | None] | None:
    """Compare the answers with the true ones, if the table has them."""
    target = saved.transform["target"]
    if target["name"] not in frame.columns:
        return None
    column = frame[target["name"]].iloc[result.rows]
    if saved.task == "regression":
        actual = pd.to_numeric(column, errors="coerce").to_numpy(dtype=np.float64)
        known = np.isfinite(actual)
        measure = regression
    else:
        actual = pd.Index(target["classes"]).get_indexer(as_text(column))
        known = actual >= 0
        measure = classification
    if not known.any():
        return None
    summary, _ = measure(result.output[known], actual[known])
    return summary


def predict_table(saved: SavedModel, frame: pd.DataFrame) -> dict[str, Any]:
    """Predictions for a whole file: a part to show and everything as CSV."""
    if len(frame) > MAX_FILE_ROWS:
        raise DataError(f"В файле больше {MAX_FILE_ROWS} строк. Разделите его на части.")
    result = predict(saved, frame)
    added = _new_columns(saved, result, frame)
    # The file may be a former result, its answers are replaced.
    full = pd.concat([frame.drop(columns=added.columns, errors="ignore"), added], axis=1)
    preview = full.head(PREVIEW_ROWS).astype(object)
    preview = preview.where(preview.notna(), None)
    return {
        "rows": len(frame),
        "failed": len(result.errors),
        "warnings": result.warnings,
        "metrics": _measure(saved, result, frame),
        "columns": list(full.columns),
        "preview": preview.to_numpy().tolist(),
        # This variant opens correctly in Excel with Russian settings.
        "csv": full.to_csv(index=False, sep=";", decimal=","),
        "inference_time_ms": result.milliseconds,
    }
