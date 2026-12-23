"""Split a table and turn it into numeric arrays.

Fill values, scaling and category lists are computed on the training rows only
and then applied to every split, so nothing leaks from validation and test data.
The fitted transform is plain JSON and is reused for predictions on new data.
"""

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from app.schemas.preparation import (
    CategoricalFeature,
    NumericFeature,
    PreparationConfig,
    SplitConfig,
)
from app.services.data import DataError
from app.services.data.profiling import is_numeric
from app.services.data.reading import number_to_text

SPLITS = ("train", "validation", "test")
MAX_OUTPUT_FEATURES = 10_000
MAX_OUTPUT_CELLS = 100_000_000
UNKNOWN_LABEL = -1


@dataclass(frozen=True)
class PreparedData:
    arrays: dict[str, np.ndarray]
    transform: dict[str, Any]
    report: dict[str, Any]


def as_text(column: pd.Series) -> pd.Series:
    """Category names of a column. Missing values stay missing."""
    present = column.dropna()
    text = present.map(number_to_text) if is_numeric(column) else present
    return text.astype("object").reindex(column.index)


# --- Splitting


def _allocate(count: int, split: SplitConfig) -> list[int]:
    """Divide rows by the shares, giving leftovers to the largest remainders."""
    exact = [count * share / 100 for share in (split.train, split.validation, split.test)]
    sizes = [int(size) for size in exact]
    order = sorted(range(3), key=lambda i: sizes[i] - exact[i])
    for index in order[: count - sum(sizes)]:
        sizes[index] += 1
    if count and sizes[0] == 0:
        sizes[sizes.index(max(sizes))] -= 1
        sizes[0] = 1
    return sizes


def split_rows(count: int, split: SplitConfig, classes: np.ndarray | None) -> dict[str, np.ndarray]:
    """Shuffled row numbers of each split. With `classes`, each class is divided separately."""
    rng = np.random.default_rng(split.seed)
    order = rng.permutation(count)
    groups = [order]
    if classes is not None:
        shuffled = classes[order]
        groups = [order[shuffled == value] for value in np.unique(classes)]

    parts: dict[str, list[np.ndarray]] = {name: [] for name in SPLITS}
    for group in groups:
        borders = np.cumsum(_allocate(len(group), split))[:-1]
        for name, part in zip(SPLITS, np.split(group, borders), strict=True):
            parts[name].append(part)
    return {name: rng.permutation(np.concatenate(part)) for name, part in parts.items()}


# --- Transforms


def _fit_numeric(values: pd.Series, feature: NumericFeature) -> dict[str, Any]:
    present = values.dropna().astype("float64")
    if present.empty:
        raise DataError(f"В обучающей выборке столбец «{feature.name}» пустой.")
    fill = {
        "drop_rows": lambda: None,
        "mean": present.mean,
        "median": present.median,
        "most_frequent": lambda: present.mode().iloc[0],
        "constant": lambda: feature.fill_value,
    }[feature.missing]()

    filled = present if fill is None else values.astype("float64").fillna(fill)
    q1, median, q3 = filled.quantile([0.25, 0.5, 0.75])
    offset, scale = {
        "none": (0.0, 1.0),
        "minmax": (filled.min(), filled.max() - filled.min()),
        "standard": (filled.mean(), filled.std(ddof=0)),
        "robust": (median, q3 - q1),
    }[feature.scaling]
    return {
        "name": feature.name,
        "kind": "numeric",
        "fill": None if fill is None else float(fill),
        "offset": float(offset),
        # A constant column has no spread; dividing by 1 turns it into zeros.
        "scale": float(scale) or 1.0,
        # The range of the training rows. Answers outside of it are less reliable.
        "low": float(present.min()),
        "high": float(present.max()),
        "outputs": [feature.name],
    }


def _fit_categorical(values: pd.Series, feature: CategoricalFeature) -> dict[str, Any]:
    text = as_text(values)
    if text.notna().sum() == 0:
        raise DataError(f"В обучающей выборке столбец «{feature.name}» пустой.")
    fill = {
        "drop_rows": lambda: None,
        "most_frequent": lambda: text.mode().iloc[0],
        "constant": lambda: feature.fill_value,
    }[feature.missing]()
    if fill is not None:
        text = text.fillna(fill)
    categories = sorted(text.dropna().unique())
    one_hot = feature.encoding == "one_hot"
    return {
        "name": feature.name,
        "kind": "categorical",
        "fill": fill,
        "encoding": feature.encoding,
        "categories": categories,
        "outputs": [f"{feature.name}={c}" for c in categories] if one_hot else [feature.name],
    }


def fit_features(frame: pd.DataFrame, config: PreparationConfig) -> list[dict[str, Any]]:
    return [
        _fit_numeric(frame[feature.name], feature)
        if isinstance(feature, NumericFeature)
        else _fit_categorical(frame[feature.name], feature)
        for feature in config.features
    ]


def apply_features(
    frame: pd.DataFrame, features: list[dict[str, Any]]
) -> tuple[np.ndarray, dict[str, int]]:
    """Return the feature matrix and the number of unknown categories per column.

    An unknown category becomes all zeros in one-hot encoding and -1 in label encoding.
    """
    width = sum(len(feature["outputs"]) for feature in features)
    result = np.zeros((len(frame), width), dtype=np.float32)
    unknown: dict[str, int] = {}
    position = 0
    for feature in features:
        name = feature["name"]
        column = frame[name] if feature["kind"] == "numeric" else as_text(frame[name])
        if feature["fill"] is not None:
            column = column.fillna(feature["fill"])
        elif column.isna().any():
            raise DataError(f"В столбце «{name}» есть пропуски.")

        if feature["kind"] == "numeric":
            scaled = (column.to_numpy(dtype=np.float64) - feature["offset"]) / feature["scale"]
            if len(scaled) and np.abs(scaled).max() > np.finfo(np.float32).max:
                raise DataError(f"В столбце «{name}» слишком большие числа.")
            result[:, position] = scaled
        else:
            codes = pd.Index(feature["categories"]).get_indexer(column)
            missed = int((codes < 0).sum())
            if missed:
                unknown[name] = missed
            if feature["encoding"] == "one_hot":
                rows = np.flatnonzero(codes >= 0)
                result[rows, position + codes[rows]] = 1
            else:
                result[:, position] = codes  # get_indexer marks unknown values with -1
        position += len(feature["outputs"])
    return result, unknown


# --- The whole pipeline


def _select_rows(
    frame: pd.DataFrame, config: PreparationConfig
) -> tuple[pd.DataFrame, dict[str, int]]:
    removed = {}
    before = len(frame)
    frame = frame.dropna(subset=[config.target])
    removed["missing_target"] = before - len(frame)

    before = len(frame)
    if config.drop_duplicates:
        frame = frame.drop_duplicates()
    removed["duplicates"] = before - len(frame)

    before = len(frame)
    required = [feature.name for feature in config.features if feature.missing == "drop_rows"]
    if required:
        frame = frame.dropna(subset=required)
    removed["missing_features"] = before - len(frame)
    return frame.reset_index(drop=True), removed


def prepare(frame: pd.DataFrame, config: PreparationConfig) -> PreparedData:
    total = len(frame)
    frame, removed = _select_rows(frame, config)

    classes: list[str] | None = None
    if config.task == "classification":
        labels = as_text(frame[config.target])
        # Class names are not a learned statistic, so all rows may define them.
        classes = sorted(labels.unique())
        if len(classes) < 2:
            raise DataError("После очистки остался один класс. Измените обработку пропусков.")
        target = pd.Index(classes).get_indexer(labels).astype(np.int64)
    else:
        target = frame[config.target].to_numpy(dtype=np.float32)
        if not np.isfinite(target).all():
            raise DataError("В целевом столбце слишком большие числа.")

    stratify = classes is not None and config.split.stratify
    rows = split_rows(len(frame), config.split, target if stratify else None)
    names = {"train": "обучающей", "validation": "валидационной", "test": "тестовой"}
    for name in SPLITS:
        if getattr(config.split, name) and len(rows[name]) == 0:
            raise DataError(f"Для {names[name]} выборки не хватило строк.")

    features = fit_features(frame.iloc[rows["train"]], config)
    outputs = [output for feature in features for output in feature["outputs"]]
    if len(outputs) > MAX_OUTPUT_FEATURES or len(outputs) * len(frame) > MAX_OUTPUT_CELLS:
        raise DataError("После кодирования получилось слишком много столбцов.")

    arrays: dict[str, np.ndarray] = {}
    splits: dict[str, Any] = {}
    warnings: list[str] = []
    for name in SPLITS:
        matrix, unknown = apply_features(frame.iloc[rows[name]], features)
        labels_part = target[rows[name]]
        arrays[f"X_{name}"], arrays[f"y_{name}"] = matrix, labels_part
        splits[name] = {"rows": len(matrix)}
        if classes is not None:
            counts = np.bincount(labels_part, minlength=len(classes)).tolist()
            splits[name]["classes"] = counts
            if name == "train" and 0 in counts:
                warnings.append("Не все классы попали в обучающую выборку.")
        for column, count in unknown.items():
            warnings.append(
                f"В {names[name]} выборке столбец «{column}» содержит категории, "
                f"которых нет в обучающей (строк: {count})."
            )

    return PreparedData(
        arrays=arrays,
        transform={
            "features": features,
            "target": {"name": config.target, "task": config.task, "classes": classes},
        },
        report={
            "rows_total": total,
            "rows_removed": removed,
            "splits": splits,
            "classes": classes,
            "input_features": len(features),
            "output_features": len(outputs),
            "output_names": outputs[:200],
            "warnings": warnings,
        },
    )
