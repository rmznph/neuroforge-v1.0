"""Train a small network on the iris example with NEUROFORGE Core.

Run from the root of the repository: python scripts/train_iris.py
"""

import csv
from pathlib import Path

import numpy as np

from neural_core import Table, Trainer
from neural_spec import Architecture, TrainingConfig
from neural_spec.training import Adam

IRIS = Path(__file__).resolve().parents[1] / "datasets" / "examples" / "iris.csv"

ARCHITECTURE = Architecture.model_validate(
    {
        "nodes": [
            {"id": "input", "type": "input", "features": 4},
            {"id": "hidden", "type": "dense", "units": 16},
            {"id": "relu", "type": "relu"},
            {"id": "output", "type": "output", "units": 3},
        ],
        "edges": [
            {"source": "input", "target": "hidden"},
            {"source": "hidden", "target": "relu"},
            {"source": "relu", "target": "output"},
        ],
    }
)


def main() -> None:
    with IRIS.open(encoding="utf-8") as file:
        rows = list(csv.reader(file))[1:]
    x = np.array([row[:-1] for row in rows], dtype=float)
    classes, y = np.unique([row[-1] for row in rows], return_inverse=True)

    order = np.random.default_rng(0).permutation(len(x))
    train, test = order[:120], order[120:]
    # The scale is computed from the training rows only.
    x = (x - x[train].mean(axis=0)) / x[train].std(axis=0)

    config = TrainingConfig(epochs=50, batch_size=16, optimizer=Adam(learning_rate=0.01))
    trainer = Trainer(
        ARCHITECTURE, "classification", config, Table(x[train], y[train]), Table(x[test], y[test])
    )
    print("Эпоха  Ошибка  Точность на новых данных")
    for result in trainer.run():
        if result.epoch == 1 or result.epoch % 10 == 0:
            print(f"{result.epoch:5}  {result.train_loss:.4f}  {result.validation_accuracy:.1%}")

    print("\nПримеры предсказаний:")
    probabilities = trainer.network.probabilities(x[test[:3]])
    for row, right in zip(probabilities, y[test[:3]], strict=True):
        best = row.argmax()
        print(f"  {classes[best]} (уверенность {row[best]:.0%}), на самом деле {classes[right]}")


if __name__ == "__main__":
    main()
