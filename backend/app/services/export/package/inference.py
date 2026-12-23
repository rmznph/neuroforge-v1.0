"""Predictions of a network trained in NEUROFORGE.

From the command line, with the columns of the training data in a CSV file:

    pip install -r requirements.txt
    python inference.py data.csv result.csv

From Python:

    from inference import predict
    predict([{"column": 1.5, "other": "text"}])
"""

import csv
import json
import sys
from pathlib import Path

import numpy as np
from network import Network

FOLDER = Path(__file__).resolve().parent


def _read(name):
    return json.loads((FOLDER / name).read_text(encoding="utf-8"))


def _is_missing(value):
    return value is None or (isinstance(value, str) and not value.strip()) or value != value


def _number(value):
    return float(value.strip().replace(",", ".") if isinstance(value, str) else value)


def _category(value, categories):
    """The place of a value in the list, or -1. The numbers 1 and 1.0 are the same category."""
    text = str(value).strip()
    if text not in categories:
        try:
            number = _number(text)
            text = str(int(number)) if number.is_integer() else str(number)
        except (ValueError, OverflowError):
            return -1
    return categories.index(text) if text in categories else -1


def prepare(rows, features):
    """Turn rows into numbers in the same way as before the training."""
    table = np.zeros((len(rows), sum(len(feature["outputs"]) for feature in features)))
    for i, row in enumerate(rows):
        position = 0
        for feature in features:
            name = feature["name"]
            value = row.get(name)
            if _is_missing(value):
                value = feature["fill"]
            if value is None:
                raise ValueError(f"Row {i + 1}: no value for the column {name!r}")
            if feature["kind"] == "numeric":
                table[i, position] = (_number(value) - feature["offset"]) / feature["scale"]
            else:
                place = _category(value, feature["categories"])
                if feature["encoding"] == "label":
                    table[i, position] = place
                elif place >= 0:
                    table[i, position + place] = 1
            position += len(feature["outputs"])
    return table.astype(np.float32)


def _probabilities(output):
    if output.shape[1] == 1:
        # The only output is the logit of the second class.
        output = np.hstack([np.zeros_like(output), output])
    exponents = np.exp(output - output.max(axis=1, keepdims=True))
    return exponents / exponents.sum(axis=1, keepdims=True)


def predict(rows):
    """Take a list of dicts, return a list of {"class", "probabilities"} or {"value"}."""
    preprocessing = _read("preprocessing.json")
    network = Network(_read("architecture.json"), FOLDER)
    output = np.asarray(network(prepare(rows, preprocessing["features"])), dtype=np.float64)
    classes = preprocessing["target"]["classes"]
    if classes is None:
        return [{"value": float(value)} for value in output[:, 0]]
    return [
        {
            "class": classes[int(shares.argmax())],
            "probabilities": dict(zip(classes, shares.tolist(), strict=True)),
        }
        for shares in _probabilities(output)
    ]


def main():
    if len(sys.argv) != 3:
        sys.exit("Usage: python inference.py data.csv result.csv")
    with open(sys.argv[1], encoding="utf-8-sig", newline="") as file:
        header = file.readline()
        delimiter = max(",;\t|", key=header.count)
        file.seek(0)
        rows = list(csv.DictReader(file, delimiter=delimiter))
    if not rows:
        sys.exit("The file has no rows")
    results = predict(rows)
    for row, result in zip(rows, results, strict=True):
        if "value" in result:
            row["prediction"] = result["value"]
        else:
            row["prediction"] = result["class"]
            row["confidence"] = max(result["probabilities"].values())
    with open(sys.argv[2], "w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, list(rows[0]), delimiter=delimiter, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"Rows: {len(rows)}, saved to {sys.argv[2]}")


if __name__ == "__main__":
    main()
