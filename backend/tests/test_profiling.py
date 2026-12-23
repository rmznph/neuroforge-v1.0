import json

import numpy as np
import pandas as pd

from app.services.data.profiling import preview_table, profile_table


def test_profile():
    frame = pd.DataFrame(
        {
            "x": [1.0, 2.0, 3.0, 4.0, 100.0, np.nan, 1.0],
            "y": [1, 2, 3, 4, 100, 5, 1],
            "c": ["a", "a", "b", None, "a", "b", "a"],
        }
    )
    profile = profile_table(frame)
    x, y, c = profile["columns"]

    assert (profile["rows"], profile["duplicates"], profile["missing"]) == (7, 1, 2)
    assert (x["kind"], x["integer"], x["missing"], x["unique"]) == ("numeric", True, 1, 5)
    statistics = x["statistics"]
    assert (statistics["min"], statistics["max"], statistics["median"]) == (1, 100, 2.5)
    assert statistics["mean"] == 18.5
    assert statistics["outliers"] == 1
    assert sum(statistics["histogram"]["counts"]) == 6
    assert c["top_values"] == [{"value": "a", "count": 4}, {"value": "b", "count": 2}]
    assert c["statistics"] is None
    assert profile["correlation"]["columns"] == ["x", "y"]
    assert abs(profile["correlation"]["values"][0][1] - 1) < 1e-9


def test_extreme_columns_give_valid_json():
    frame = pd.DataFrame(
        {
            "constant": [5.0, 5.0],
            "empty": [np.nan, np.nan],
            "huge": [-1.7e308, 1.7e308],
            "narrow": [1.0, np.nextafter(1.0, 2)],
        }
    )
    json.dumps([profile_table(frame), preview_table(frame)], allow_nan=False)


def test_preview_is_limited():
    preview = preview_table(pd.DataFrame({"a": range(500), "b": ["x" * 999] * 500}))
    assert len(preview["rows"]) == 100
    assert len(preview["rows"][0][1]) == 200
