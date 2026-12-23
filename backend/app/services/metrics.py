"""Quality of a trained network on every split of the data."""

from collections.abc import Callable
from typing import Any

import numpy as np

from neural_spec import Table, Task

SPLITS = ("train", "validation", "test")
# A random part of a larger split measures the same quality with much less memory.
MAX_ROWS = 100_000
# With more classes the matrix and the curves are unreadable.
MAX_DETAILED_CLASSES = 50
CURVE_POINTS = 100
SCATTER_POINTS = 500
ERROR_BINS = 25

Summary = dict[str, float | None]


def evaluate(
    predict: Callable[[np.ndarray], np.ndarray], tables: dict[str, Table], task: Task
) -> tuple[dict[str, Summary], dict[str, Any]]:
    """Return short metrics and a detailed report, both by split. Empty splits are left out.

    `predict` gives the raw output of a network: logits or predicted values.
    """
    measure = classification if task == "classification" else regression
    metrics, report = {}, {}
    for name, (x, y) in tables.items():
        if len(x) == 0:
            continue
        if len(x) > MAX_ROWS:
            rows = np.random.default_rng(0).choice(len(x), MAX_ROWS, replace=False)
            x, y = x[rows], y[rows]
        metrics[name], report[name] = measure(predict(x), y)
    return metrics, report


def _divide(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Division where 0 / 0 is 0, as is usual for precision and recall."""
    return np.divide(a, b, out=np.zeros(len(a)), where=b != 0)


def _mean(values: list[float | None]) -> float | None:
    known = [value for value in values if value is not None]
    return float(np.mean(known)) if known else None


def _thin(*lines: np.ndarray) -> list[list[float]]:
    """Points of a curve, few enough to be drawn."""
    chosen = np.unique(np.linspace(0, len(lines[0]) - 1, CURVE_POINTS).round().astype(int))
    return [[round(float(line[i]), 5) for line in lines] for i in chosen]


def _curves(scores: np.ndarray, truth: np.ndarray) -> dict[str, Any]:
    """How well the scores of one class separate its rows from the others."""
    positives = int(truth.sum())
    negatives = len(truth) - positives
    if not positives or not negatives:
        return {"roc_auc": None, "pr_auc": None, "roc": None, "pr": None}
    # Equal scores must stay equal after the rounding errors of the network.
    scores = scores.round(10)
    order = np.argsort(-scores, kind="stable")
    # Rows with equal scores cannot be separated, so they make one step.
    steps = np.append(np.flatnonzero(np.diff(scores[order])), len(scores) - 1)
    found = np.cumsum(truth[order])[steps]
    recall = found / positives
    precision = found / (steps + 1)
    false_rate = (steps + 1 - found) / negatives
    x, y = np.append(0, false_rate), np.append(0, recall)
    return {
        "roc_auc": float(np.sum(np.diff(x) * (y[1:] + y[:-1]) / 2)),
        # Average precision: unlike the trapezoid rule, it does not flatter the curve.
        "pr_auc": float(np.sum(np.diff(recall, prepend=0) * precision)),
        "roc": _thin(x, y),
        "pr": _thin(np.append(0, recall), np.append(precision[0], precision)),
    }


def classification(logits: np.ndarray, y: np.ndarray) -> tuple[Summary, dict[str, Any]]:
    logits = np.asarray(logits, dtype=np.float64)
    if logits.shape[1] == 1:
        # One output is the logit of the second class against zero for the first.
        logits = np.hstack([np.zeros_like(logits), logits])
    logits = logits - logits.max(axis=1, keepdims=True)
    log_probabilities = logits - np.log(np.exp(logits).sum(axis=1, keepdims=True))
    count = logits.shape[1]
    predicted = logits.argmax(axis=1)

    matrix = np.bincount(y * count + predicted, minlength=count**2).reshape(count, count)
    correct, support = np.diag(matrix), matrix.sum(axis=1)
    precision = _divide(correct, matrix.sum(axis=0))
    recall = _divide(correct, support)
    f1 = _divide(2 * precision * recall, precision + recall)
    curves = [_curves(log_probabilities[:, i], y == i) for i in range(count)]
    # Classes that are neither present nor predicted say nothing about the network.
    seen = (support + matrix.sum(axis=0)) > 0

    summary = {
        "accuracy": float(correct.sum() / len(y)),
        "precision": float(precision[seen].mean()),
        "recall": float(recall[seen].mean()),
        "f1": float(f1[seen].mean()),
        "roc_auc": _mean([curve["roc_auc"] for curve in curves]),
        "pr_auc": _mean([curve["pr_auc"] for curve in curves]),
        "loss": float(-log_probabilities[np.arange(len(y)), y].mean()),
        # The accuracy of always answering with the most frequent class.
        "baseline_accuracy": float(support.max() / len(y)),
    }
    is_detailed = count <= MAX_DETAILED_CLASSES
    report = {
        "rows": len(y),
        "matrix": matrix.tolist() if is_detailed else None,
        "classes": [
            {
                "precision": float(precision[i]),
                "recall": float(recall[i]),
                "f1": float(f1[i]),
                "rows": int(support[i]),
                **{
                    name: value
                    for name, value in curves[i].items()
                    if is_detailed or name not in {"roc", "pr"}
                },
            }
            for i in range(count)
        ],
    }
    return summary, report


def regression(output: np.ndarray, y: np.ndarray) -> tuple[Summary, dict[str, Any]]:
    predicted = np.asarray(output, dtype=np.float64).reshape(len(y))
    y = y.astype(np.float64)
    errors = predicted - y
    mse = float(np.mean(errors**2))
    variance = float(y.var())
    counts, edges = np.histogram(errors, bins=ERROR_BINS)
    shown = np.random.default_rng(0).permutation(len(y))[:SCATTER_POINTS]
    summary = {
        "mae": float(np.abs(errors).mean()),
        "mse": mse,
        "rmse": mse**0.5,
        # Compared with always answering with the mean, which makes 0.
        "r2": 1 - mse / variance if variance else None,
    }
    report = {
        "rows": len(y),
        "points": [[float(y[i]), float(predicted[i])] for i in shown],
        "errors": {"counts": counts.tolist(), "edges": edges.tolist()},
    }
    return summary, report
