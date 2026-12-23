"""Statistics shown to the user after an upload."""

from typing import Any

import numpy as np
import pandas as pd

PREVIEW_ROWS = 100
PREVIEW_TEXT_LENGTH = 200
TOP_VALUES = 20
MAX_BINS = 20
MAX_CORRELATION_COLUMNS = 30


def is_numeric(column: pd.Series) -> bool:
    return pd.api.types.is_numeric_dtype(column)


def _number(value: Any) -> float | None:
    """A JSON-safe number: NaN and infinity become None."""
    number = float(value)
    return number if np.isfinite(number) else None


def _numeric_profile(values: pd.Series) -> dict[str, Any]:
    values = values.astype("float64")
    q1, median, q3 = values.quantile([0.25, 0.5, 0.75])
    fence = 1.5 * (q3 - q1)
    counts: list[int] = []
    edges: list[float] = []
    if np.isfinite(values.max() - values.min()):
        bins = min(MAX_BINS, max(1, values.nunique()))
        try:
            histogram, bin_edges = np.histogram(values, bins=bins)
            counts, edges = histogram.tolist(), bin_edges.tolist()
        except ValueError:
            pass  # The range is too narrow for floating-point bins.
    return {
        "min": _number(values.min()),
        "max": _number(values.max()),
        "mean": _number(values.mean()),
        "median": _number(median),
        "std": _number(values.std()),
        "q1": _number(q1),
        "q3": _number(q3),
        "outliers": int(((values < q1 - fence) | (values > q3 + fence)).sum()),
        "histogram": {"counts": counts, "edges": edges},
    }


def _column_profile(column: pd.Series) -> dict[str, Any]:
    present = column.dropna()
    numeric = is_numeric(column)
    top = present.value_counts().head(TOP_VALUES)
    return {
        "name": column.name,
        "kind": "numeric" if numeric else "categorical",
        "integer": numeric and bool((present % 1 == 0).all()),
        "missing": int(column.isna().sum()),
        "unique": int(present.nunique()),
        "top_values": [
            {
                "value": float(value) if numeric else value[:PREVIEW_TEXT_LENGTH],
                "count": int(count),
            }
            for value, count in top.items()
        ],
        "statistics": _numeric_profile(present) if numeric and len(present) else None,
    }


def _correlation(frame: pd.DataFrame) -> dict[str, Any] | None:
    names = [name for name in frame.columns if is_numeric(frame[name])][:MAX_CORRELATION_COLUMNS]
    if len(names) < 2:
        return None
    matrix = frame[names].astype("float64").corr().to_numpy()
    return {"columns": names, "values": [[_number(value) for value in row] for row in matrix]}


def profile_table(frame: pd.DataFrame) -> dict[str, Any]:
    return {
        "rows": len(frame),
        "duplicates": int(frame.duplicated().sum()),
        "missing": int(frame.isna().sum().sum()),
        "columns": [_column_profile(frame[name]) for name in frame.columns],
        "correlation": _correlation(frame),
    }


def preview_table(frame: pd.DataFrame) -> dict[str, Any]:
    def cell(value: Any) -> Any:
        if pd.isna(value):
            return None
        return value[:PREVIEW_TEXT_LENGTH] if isinstance(value, str) else float(value)

    rows = frame.head(PREVIEW_ROWS).itertuples(index=False, name=None)
    return {
        "columns": list(frame.columns),
        "rows": [[cell(value) for value in row] for row in rows],
    }
