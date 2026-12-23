"""Training with hand-written gradients. The order of epochs and batches is in the base class."""

from collections.abc import Iterator
from typing import Any

import numpy as np

from neural_core.engine.network import Network
from neural_core.losses import LOSSES
from neural_core.optimizers import OPTIMIZERS
from neural_core.tensor import Array
from neural_spec import Architecture, BaseTrainer, Table, Task, Totals, TrainingConfig
from neural_spec.trainer import to_prediction


class Trainer(BaseTrainer):
    engine = "numpy"
    network: Network

    def __init__(
        self,
        architecture: Architecture,
        task: Task,
        config: TrainingConfig,
        train: Table,
        validation: Table | None = None,
    ):
        super().__init__(architecture, task, config, train, validation)
        self.network = Network(architecture, task, config.seed)
        self._loss = LOSSES[self.loss]
        self._optimizer = OPTIMIZERS[config.optimizer.type](config.optimizer)

    def _train_batches(self, batches: Iterator[Array]) -> tuple[Totals, dict[str, float]]:
        total_loss, correct, steps = 0.0, 0, 0
        norms = dict.fromkeys(self.network.parameters, 0.0)
        for rows in batches:
            x, y = self._train.x[rows], self._train.y[rows]
            output = self.network.forward(x, training=True)
            loss, gradient = self._loss(output, y)
            self.network.backward(gradient)
            gradients = self.network.gradients
            self._optimizer.step(self.network.parameters, gradients)

            total_loss += loss * len(rows)
            correct += np.count_nonzero(to_prediction(output, self.task) == y)
            steps += 1
            for name, value in gradients.items():
                norms[name] += float(np.linalg.norm(value))
        return Totals(total_loss, correct), {name: value / steps for name, value in norms.items()}

    def _evaluate(self, table: Table) -> Totals:
        output = self.network.output(table.x)
        loss, _ = self._loss(output, table.y)
        correct = np.count_nonzero(to_prediction(output, self.task) == table.y)
        return Totals(loss * len(output), correct)

    def _engine_state(self) -> tuple[dict[str, Array], dict[str, Any]]:
        return self._optimizer.state, {
            "dropout_rng": self.network.dropout_rng.bit_generator.state,
        }

    def _load_engine_state(self, arrays: dict[str, Array], values: dict[str, Any]) -> None:
        self._optimizer.state = arrays
        self.network.dropout_rng.bit_generator.state = values["dropout_rng"]
