import json

import numpy as np
import pandas as pd
import pytest

from app.schemas.preparation import PreparationConfig, SplitConfig
from app.services.data import DataError
from app.services.data.preprocessing import apply_features, fit_features, prepare, split_rows
from app.services.data.profiling import profile_table
from app.services.data.validation import check_config


def config(features, **changes):
    return PreparationConfig.model_validate(
        {"task": "classification", "target": "y", "features": features, **changes}
    )


def numeric(name="x", **options):
    return {"kind": "numeric", "name": name, **options}


def categorical(name="c", **options):
    return {"kind": "categorical", "name": name, **options}


def table(rows=200):
    rng = np.random.default_rng(0)
    x = rng.normal(10, 3, rows)
    x[::10] = np.nan
    return pd.DataFrame(
        {
            "x": x,
            "c": rng.choice(["red", "green", "blue"], rows),
            "y": np.where(np.arange(rows) % 10 < 8, "common", "rare"),
        }
    )


def test_split_covers_every_row_once():
    parts = split_rows(103, SplitConfig(), None)
    assert [len(parts[name]) for name in ("train", "validation", "test")] == [72, 16, 15]
    assert sorted(np.concatenate(list(parts.values()))) == list(range(103))


def test_split_depends_only_on_seed():
    first, same = (split_rows(50, SplitConfig(seed=1), None)["train"] for _ in range(2))
    other = split_rows(50, SplitConfig(seed=2), None)["train"]
    assert first.tolist() == same.tolist() != other.tolist()


def test_stratified_split_keeps_class_shares():
    classes = np.array([0] * 80 + [1] * 20)
    parts = split_rows(100, SplitConfig(), classes)
    assert {name: int(classes[rows].sum()) for name, rows in parts.items()} == {
        "train": 14,
        "validation": 3,
        "test": 3,
    }


@pytest.mark.parametrize("split", [SplitConfig(), SplitConfig(train=10, validation=45, test=45)])
def test_rare_class_always_reaches_training(split):
    classes = np.array([0] * 30 + [1])
    assert 30 in split_rows(31, split, classes)["train"]


def test_statistics_come_from_training_rows_only():
    """Changing validation and test values must not change the fitted transform."""
    frame = table()
    settings = config([numeric(missing="mean"), categorical()])
    rows = split_rows(len(frame), settings.split, (frame["y"] == "rare").to_numpy())
    changed = frame.copy()
    held_out = np.concatenate([rows["validation"], rows["test"]])
    changed.loc[held_out, "x"] = 1e6
    changed.loc[held_out, "c"] = "never seen"

    original, leaked = prepare(frame, settings), prepare(changed, settings)
    assert original.transform == leaked.transform
    np.testing.assert_array_equal(original.arrays["X_train"], leaked.arrays["X_train"])
    assert len(leaked.report["warnings"]) == 2


@pytest.mark.parametrize(
    ("scaling", "expected"),
    [
        ("none", [0, 1, 2, 3, 10]),
        ("minmax", [0, 0.1, 0.2, 0.3, 1]),
        ("standard", (np.array([0, 1, 2, 3, 10]) - 3.2) / np.std([0, 1, 2, 3, 10])),
        ("robust", [-1, -0.5, 0, 0.5, 4]),
    ],
)
def test_scaling(scaling, expected):
    frame = pd.DataFrame({"x": [0, 1, 2, 3, 10]})
    matrix, _ = apply_features(frame, fit_features(frame, config([numeric(scaling=scaling)])))
    np.testing.assert_allclose(matrix[:, 0], expected, rtol=1e-6)


@pytest.mark.parametrize(
    ("strategy", "expected"), [("mean", 3), ("median", 2), ("most_frequent", 1), ("constant", -7)]
)
def test_missing_numbers(strategy, expected):
    frame = pd.DataFrame({"x": [1, 1, 3, 7, np.nan]})
    feature = numeric(missing=strategy, fill_value=-7, scaling="none")
    matrix, _ = apply_features(frame, fit_features(frame, config([feature])))
    assert matrix[4, 0] == expected


def test_encodings_and_unknown_categories():
    train = pd.DataFrame({"c": ["b", "a", None, "b"]})
    new = pd.DataFrame({"c": ["a", "b", "z", None]})
    one_hot = fit_features(train, config([categorical()]))
    label = fit_features(train, config([categorical(encoding="label")]))
    assert one_hot[0]["outputs"] == ["c=a", "c=b"]
    matrix, unknown = apply_features(new, one_hot)
    assert matrix.tolist() == [[1, 0], [0, 1], [0, 0], [0, 1]]
    assert unknown == {"c": 1}
    assert apply_features(new, label)[0][:, 0].tolist() == [0, 1, -1, 1]


def test_numeric_codes_as_categories():
    frame = pd.DataFrame({"c": [1.0, 2.0, np.nan, 1.0]})
    fitted = fit_features(frame, config([categorical()]))
    assert fitted[0]["categories"] == ["1", "2"]


def test_constant_column_gives_zeros():
    frame = pd.DataFrame({"x": [5.0, 5.0]})
    matrix, _ = apply_features(frame, fit_features(frame, config([numeric()])))
    assert matrix.tolist() == [[0], [0]]


def test_removed_rows_are_reported():
    frame = table(100).assign(row=range(100))
    frame.loc[0, "y"] = None
    frame.loc[2] = frame.loc[1]
    result = prepare(frame, config([numeric(missing="drop_rows")], drop_duplicates=True))
    # x is missing in 10 rows, one of which has no target either.
    assert result.report["rows_removed"] == {
        "missing_target": 1,
        "duplicates": 1,
        "missing_features": 9,
    }
    assert sum(part["rows"] for part in result.report["splits"].values()) == 89


def test_transform_survives_json():
    frame = table()
    result = prepare(frame, config([numeric(), categorical()]))
    restored = json.loads(json.dumps(result.transform, allow_nan=False))
    np.testing.assert_array_equal(
        apply_features(frame, restored["features"])[0],
        apply_features(frame, result.transform["features"])[0],
    )


def test_regression_target_is_kept():
    frame = pd.DataFrame({"x": range(20), "y": np.arange(20) / 2})
    result = prepare(frame, config([numeric(scaling="none")], task="regression"))
    np.testing.assert_allclose(result.arrays["y_train"], result.arrays["X_train"][:, 0] / 2)
    assert result.transform["target"]["classes"] is None


def test_too_few_rows():
    frame = pd.DataFrame({"x": [1, 2], "y": ["a", "b"]})
    with pytest.raises(DataError, match="не хватило строк"):
        prepare(frame, config([numeric()]))


@pytest.mark.parametrize(
    ("changes", "column"),
    [
        ({"target": "nope"}, None),
        ({"features": []}, None),
        ({"features": [numeric("y")]}, "y"),
        ({"features": [numeric("nope")]}, "nope"),
        ({"features": [numeric("c")]}, "c"),
        ({"features": [numeric(), numeric()]}, "x"),
        ({"features": [numeric(missing="constant")]}, "x"),
        ({"features": [numeric("empty")]}, "empty"),
        ({"task": "regression"}, "y"),
        ({"features": [categorical("x")]}, "x"),
    ],
)
def test_config_errors(changes, column):
    frame = table().assign(empty=np.nan)
    settings = config(**{"features": [numeric()], **changes})
    issues = check_config(settings, profile_table(frame))
    assert (column, "error") in [(issue.column, issue.severity) for issue in issues]


def test_good_config_has_no_issues():
    settings = config([numeric(), categorical()])
    assert check_config(settings, profile_table(table())) == []
