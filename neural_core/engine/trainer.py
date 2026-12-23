"""The training loop. It goes epoch by epoch, so it can be paused and saved between them."""

import json
import time
from collections.abc import Iterator
from typing import BinaryIO, NamedTuple

import numpy as np

from neural_core.engine.network import Network, to_prediction
from neural_core.layers import BatchNorm1D
from neural_core.losses import LOSSES
from neural_core.optimizers import OPTIMIZERS
from neural_core.tensor import Array
from neural_spec import Architecture, EpochResult, Task, TrainingConfig, resolve_loss


class TrainingDivergedError(Exception):
    """The loss became infinite or NaN."""


class Table(NamedTuple):
    """Inputs with shape (rows, features) and one target per row."""

    x: Array
    y: Array


class Trainer:
    def __init__(
        self,
        architecture: Architecture,
        task: Task,
        config: TrainingConfig,
        train: Table,
        validation: Table | None = None,
    ):
        """Raises ValueError if the network, the settings and the data do not fit together."""
        if validation is not None and len(validation.x) == 0:
            validation = None
        if config.early_stopping and validation is None:
            raise ValueError("Early stopping needs validation data")
        self.config = config
        self.network = Network(architecture, task, config.seed)
        self._loss = LOSSES[resolve_loss(architecture, task, config.loss)]
        self._optimizer = OPTIMIZERS[config.optimizer.type](config.optimizer)
        self._shuffle_rng = np.random.default_rng([config.seed, 1])
        self._train = self._check(train, architecture)
        self._validation = validation and self._check(validation, architecture)
        self._has_batch_norm = any(
            isinstance(layer, BatchNorm1D) for layer in self.network.layers.values()
        )
        if self._has_batch_norm and min(len(train.x), config.batch_size) < 2:
            raise ValueError("BatchNorm needs at least two rows in a batch")

        self.epoch = 0
        self._best_loss = np.inf
        self._best_epoch = 0
        self._best_weights: dict[str, Array] = {}

    def _check(self, table: Table, architecture: Architecture) -> Table:
        x, y = np.asarray(table.x, dtype=np.float64), np.asarray(table.y)
        features = next(node.features for node in architecture.nodes if node.type == "input")
        if x.ndim != 2 or x.shape[1] != features:
            raise ValueError(f"The network needs {features} features, the data is {x.shape}")
        if len(x) == 0 or y.shape != (len(x),):
            raise ValueError("The data needs at least one row and one target for each")
        if self.network.task == "regression":
            y = y.astype(np.float64)
        else:
            units = next(node.units for node in architecture.nodes if node.type == "output")
            y = y.astype(np.int64)
            if y.min() < 0 or y.max() >= max(units, 2):
                raise ValueError("The data has classes that the network has no outputs for")
        if not np.isfinite(x).all() or not np.isfinite(y).all():
            raise ValueError("The data has missing or infinite values")
        return Table(x, y)

    @property
    def is_finished(self) -> bool:
        patience = self.config.early_stopping
        is_stuck = patience is not None and self.epoch - self._best_epoch >= patience
        return self.epoch >= self.config.epochs or is_stuck

    def run(self) -> Iterator[EpochResult]:
        """Train to the end. Leaving the loop pauses training, calling `run` again resumes it."""
        while not self.is_finished:
            yield self.run_epoch()

    def run_epoch(self) -> EpochResult:
        started = time.perf_counter()
        # Overflow is reported below, by the check of the loss.
        with np.errstate(over="ignore", invalid="ignore"):
            train_loss, train_accuracy, norms = self._train_epoch()
            validation_loss, validation_accuracy = self._validate()
        self.epoch += 1
        for loss in (train_loss, validation_loss):
            if loss is not None and not np.isfinite(loss):
                raise TrainingDivergedError(
                    f"The loss became infinite in epoch {self.epoch}. Try a lower learning rate."
                )
        if self.config.early_stopping and validation_loss is not None:
            self._remember_best(validation_loss)
        return EpochResult(
            epoch=self.epoch,
            train_loss=train_loss,
            train_accuracy=train_accuracy,
            validation_loss=validation_loss,
            validation_accuracy=validation_accuracy,
            learning_rate=self._optimizer.learning_rate,
            seconds=time.perf_counter() - started,
            gradient_norms=norms,
        )

    def _remember_best(self, validation_loss: float) -> None:
        if validation_loss < self._best_loss:
            self._best_loss, self._best_epoch = validation_loss, self.epoch
            self._best_weights = {
                name: value.copy() for name, value in self.network.weights.items()
            }
        if self.is_finished:
            self.network.load_weights(self._best_weights)

    def _batches(self) -> Iterator[Array]:
        """Row numbers in random order, in parts of `batch_size`."""
        order = self._shuffle_rng.permutation(len(self._train.x))
        size = self.config.batch_size
        ends = list(range(size, len(order), size))
        if self._has_batch_norm and ends and len(order) - ends[-1] == 1:
            # BatchNorm cannot work with a single row, so it joins the previous batch.
            ends.pop()
        yield from np.split(order, ends)

    def _train_epoch(self) -> tuple[float, float | None, dict[str, float]]:
        total_loss, correct, steps = 0.0, 0, 0
        norms = dict.fromkeys(self.network.parameters, 0.0)
        for rows in self._batches():
            x, y = self._train.x[rows], self._train.y[rows]
            output = self.network.forward(x, training=True)
            loss, gradient = self._loss(output, y)
            self.network.backward(gradient)
            gradients = self.network.gradients
            self._optimizer.step(self.network.parameters, gradients)

            total_loss += loss * len(rows)
            correct += np.count_nonzero(to_prediction(output, self.network.task) == y)
            steps += 1
            for name, value in gradients.items():
                norms[name] += float(np.linalg.norm(value))
        count = len(self._train.x)
        return (
            total_loss / count,
            self._accuracy(correct, count),
            {name: value / steps for name, value in norms.items()},
        )

    def _validate(self) -> tuple[float | None, float | None]:
        if self._validation is None:
            return None, None
        x, y = self._validation
        output = self.network.output(x)
        loss, _ = self._loss(output, y)
        correct = np.count_nonzero(to_prediction(output, self.network.task) == y)
        return loss, self._accuracy(correct, len(y))

    def _accuracy(self, correct: int, count: int) -> float | None:
        return correct / count if self.network.task == "classification" else None

    def save_checkpoint(self, file: BinaryIO) -> None:
        """Save everything needed to continue as if there had been no pause."""
        state = {
            "epoch": self.epoch,
            "best_epoch": self._best_epoch,
            # JSON has no infinity.
            "best_loss": self._best_loss if self._best_weights else None,
            "shuffle_rng": self._shuffle_rng.bit_generator.state,
            "dropout_rng": self.network.dropout_rng.bit_generator.state,
        }
        groups = {
            "weights": self.network.weights,
            "optimizer": self._optimizer.state,
            "best": self._best_weights,
        }
        arrays = {
            f"{group}/{name}": value
            for group, values in groups.items()
            for name, value in values.items()
        }
        np.savez_compressed(file, state=np.array(json.dumps(state)), **arrays)

    def load_checkpoint(self, file: BinaryIO) -> None:
        """Continue from a checkpoint of a trainer with the same network, settings and data."""
        groups: dict[str, dict[str, Array]] = {"weights": {}, "optimizer": {}, "best": {}}
        # Without pickle a file cannot run code when it is loaded.
        with np.load(file, allow_pickle=False) as saved:
            state = json.loads(str(saved["state"]))
            for key in saved.files:
                if key != "state":
                    group, _, name = key.partition("/")
                    groups[group][name] = saved[key]
        self.network.load_weights(groups["weights"])
        self._optimizer.state = groups["optimizer"]
        self._best_weights = groups["best"]
        self.epoch, self._best_epoch = state["epoch"], state["best_epoch"]
        self._best_loss = np.inf if state["best_loss"] is None else state["best_loss"]
        self._shuffle_rng.bit_generator.state = state["shuffle_rng"]
        self.network.dropout_rng.bit_generator.state = state["dropout_rng"]
