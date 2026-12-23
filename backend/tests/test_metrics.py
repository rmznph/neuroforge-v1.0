import json

import numpy as np
import pytest
from sklearn import metrics as reference

from app.services.metrics import MAX_ROWS, evaluate
from neural_spec import Table


@pytest.fixture
def rng():
    return np.random.default_rng(0)


def measure(output, y, task="classification"):
    table = Table(np.zeros((len(y), 1)), y)
    metrics, report = evaluate(lambda _: output, {"test": table}, task)
    json.dumps([metrics, report], allow_nan=False)
    return metrics["test"], report["test"]


@pytest.mark.parametrize("units", [1, 3])
def test_classification_agrees_with_scikit_learn(rng, units):
    classes = max(units, 2)
    y = rng.integers(0, classes, 400)
    # Rounding makes equal scores, which are the hard case for the curves.
    logits = rng.normal(size=(400, units)).round(1)
    logits[np.arange(400), np.minimum(y, units - 1)] += 1.0 if units > 1 else y - 0.5
    both = logits if units > 1 else np.hstack([0 * logits, logits])
    probabilities = np.exp(both) / np.exp(both).sum(axis=1, keepdims=True)
    predicted = both.argmax(axis=1)
    summary, report = measure(logits, y)

    assert report["matrix"] == reference.confusion_matrix(y, predicted).tolist()
    assert summary["accuracy"] == pytest.approx(reference.accuracy_score(y, predicted))
    precision, recall, f1, rows = reference.precision_recall_fscore_support(
        y, predicted, average=None
    )
    for name, values in {"precision": precision, "recall": recall, "f1": f1}.items():
        assert summary[name] == pytest.approx(values.mean())
        assert [item[name] for item in report["classes"]] == pytest.approx(values)
    assert [item["rows"] for item in report["classes"]] == rows.tolist()
    assert summary["loss"] == pytest.approx(reference.log_loss(y, probabilities))
    for i, item in enumerate(report["classes"]):
        scores = probabilities[:, i].round(10)
        assert item["roc_auc"] == pytest.approx(reference.roc_auc_score(y == i, scores))
        assert item["pr_auc"] == pytest.approx(reference.average_precision_score(y == i, scores))
        assert item["roc"][0] == [0, 0]
        assert item["roc"][-1] == [1, 1]
        assert item["pr"][-1][0] == 1
        assert len(item["roc"]) <= 100


def test_absent_class_has_no_curves():
    """The third class is neither present nor predicted, the first one is always right."""
    summary, report = measure(np.array([[5.0, 0, -9], [0, 5.0, -9]]), np.array([0, 1]))
    assert (summary["accuracy"], summary["f1"], summary["roc_auc"]) == (1, 1, 1)
    assert report["classes"][2]["roc"] is None


def test_single_class_in_a_split():
    summary, _ = measure(np.array([[3.0], [2.0]]), np.array([1, 1]))
    assert (summary["roc_auc"], summary["accuracy"], summary["baseline_accuracy"]) == (None, 1, 1)


def test_huge_logits_stay_finite():
    summary, _ = measure(np.array([[1e4, -1e4]]), np.array([1]))
    assert summary["loss"] == pytest.approx(2e4)


def test_many_classes_have_no_matrix(rng):
    y = np.arange(200) % 60
    _, report = measure(rng.normal(size=(200, 60)), y)
    assert report["matrix"] is None
    assert "roc" not in report["classes"][0]


def test_regression_agrees_with_scikit_learn(rng):
    y = rng.normal(100, 20, 700).astype(np.float32)
    output = (y + rng.normal(3, 5, 700))[:, None]
    summary, report = measure(output, y, "regression")
    assert summary["mae"] == pytest.approx(reference.mean_absolute_error(y, output))
    assert summary["mse"] == pytest.approx(reference.mean_squared_error(y, output))
    assert summary["rmse"] == pytest.approx(summary["mse"] ** 0.5)
    assert summary["r2"] == pytest.approx(reference.r2_score(y, output))
    assert len(report["points"]) == 500
    assert sum(report["errors"]["counts"]) == 700


def test_constant_target_has_no_r2():
    summary, _ = measure(np.array([[1.0], [2.0]]), np.array([1.0, 1.0]), "regression")
    assert summary["r2"] is None


def test_empty_split_is_left_out_and_large_one_is_sampled():
    sizes = []

    def predict(x):
        sizes.append(len(x))
        return x

    tables = {
        "train": Table(np.zeros((MAX_ROWS + 5, 1)), np.zeros(MAX_ROWS + 5)),
        "test": Table(np.zeros((0, 1)), np.zeros(0)),
    }
    metrics, _ = evaluate(predict, tables, "regression")
    assert list(metrics) == ["train"]
    assert sizes == [MAX_ROWS]
