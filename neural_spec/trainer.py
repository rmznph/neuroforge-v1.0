"""The part of training that does not depend on the engine.

It defines the order of rows, early stopping, checkpoints and the checks of data.
The mathematics is up to the engine. Training goes epoch by epoch, so it can be paused
and saved between them.
"""

import json
import time
from abc import ABC, abstractmethod
from collections.abc import Iterator, Mapping
from typing import Any, BinaryIO, ClassVar, NamedTuple, Protocol

import numpy as np

from neural_spec.analysis import layer_chain
from neural_spec.architecture import Architecture, Task
from neural_spec.snapshot import Snapshot, take_snapshot
from neural_spec.training import EpochResult, TrainingConfig, resolve_loss
from neural_spec.weights import Weights

Array = np.ndarray


class TrainingDivergedError(Exception):
    """The loss became infinite or NaN."""


class Table(NamedTuple):
    """Inputs with shape (rows, features) and one target per row."""

    x: Array
    y: Array


class Network(Protocol):
    """What both engines can do with a trained network."""

    @property
    def weights(self) -> Weights:
        """Everything that must be saved to restore the network."""

    @property
    def views(self) -> Mapping[str, Any]:
        """The same arrays or tensors without copying them."""

    def load_weights(self, weights: Weights) -> None: ...

    def trace(self, row: Array) -> dict[str, Array]:
        """What every block gives for one row, by the ids of the blocks."""

    def output(self, x: Array) -> Array:
        """The raw output: logits or predicted values."""

    def predict(self, x: Array) -> Array:
        """Class numbers for classification, values for regression."""

    def probabilities(self, x: Array) -> Array:
        """The probability of every class. Rows add up to 1."""


class Totals(NamedTuple):
    """Sums over the rows of a table."""

    loss: float
    correct: int


def to_prediction(output: Array, task: Task) -> Array:
    if task == "regression":
        return output[:, 0]
    if output.shape[1] == 1:
        return (output[:, 0] > 0).astype(np.int64)
    return output.argmax(axis=1)


def _check_table(table: Table, features: int, classes: int | None) -> Table:
    x, y = np.asarray(table.x, dtype=np.float64), np.asarray(table.y)
    if x.ndim != 2 or x.shape[1] != features:
        raise ValueError(f"The network needs {features} features, the data is {x.shape}")
    if len(x) == 0 or y.shape != (len(x),):
        raise ValueError("The data needs at least one row and one target for each")
    y = y.astype(np.float64 if classes is None else np.int64)
    if classes is not None and (y.min() < 0 or y.max() >= classes):
        raise ValueError("The data has classes that the network has no outputs for")
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("The data has missing or infinite values")
    return Table(x, y)


class BaseTrainer(ABC):
    engine: ClassVar[str]
    network: Network

    def __init__(
        self,
        architecture: Architecture,
        task: Task,
        config: TrainingConfig,
        train: Table,
        validation: Table | None = None,
    ):
        """Raises ValueError if the network, the settings and the data do not fit together."""
        chain = layer_chain(architecture, task)
        if validation is not None and len(validation.x) == 0:
            validation = None
        if config.early_stopping and validation is None:
            raise ValueError("Early stopping needs validation data")
        self.task = task
        self.config = config
        self.loss = resolve_loss(architecture, task, config.loss)
        # A single output tells two classes apart.
        classes = None if task == "regression" else max(chain[-1].units, 2)
        self._train = _check_table(train, chain[0].features, classes)
        self._validation = validation and _check_table(validation, chain[0].features, classes)
        self._chain = chain
        self._output_id = chain[-1].id
        self._target_shift, self._target_scale = 0.0, 1.0
        if task == "regression":
            self._scale_targets()
        self._has_batch_norm = any(node.type == "batch_norm" for node in chain)
        if self._has_batch_norm and min(len(train.x), config.batch_size) < 2:
            raise ValueError("BatchNorm needs at least two rows in a batch")

        self._shuffle_rng = np.random.default_rng([config.seed, 1])
        self.epoch = 0
        self._best_loss = np.inf
        self._best_epoch = 0
        self._best_weights: Weights = {}

    def _scale_targets(self) -> None:
        """Train on targets of ordinary size: prices in millions would need a huge bias first."""
        y = self._train.y
        self._target_shift, self._target_scale = float(y.mean()), float(y.std()) or 1.0

        def scaled(table: Table) -> Table:
            return Table(table.x, (table.y - self._target_shift) / self._target_scale)

        self._train = scaled(self._train)
        self._validation = self._validation and scaled(self._validation)

    def trained_weights(self) -> Weights:
        """The best weights so far, for a network that predicts targets in their own units."""
        source = self._best_weights or self.network.weights
        weights = {name: value.astype(np.float64) for name, value in source.items()}
        # The last layer is linear, so it can undo the scaling of targets.
        weights[f"{self._output_id}.weight"] *= self._target_scale
        weights[f"{self._output_id}.bias"] *= self._target_scale
        weights[f"{self._output_id}.bias"] += self._target_shift
        return weights

    def snapshot(self) -> Snapshot:
        """The network as it is now, with the signal of the first training row."""
        row = self._train.x[0]
        trace = {self._chain[0].id: row, **self.network.trace(row)}
        return take_snapshot(self._chain, self.network.views, trace)

    @abstractmethod
    def _train_batches(self, batches: Iterator[Array]) -> tuple[Totals, dict[str, float]]:
        """One pass over the training rows. Also returns average gradient norms."""

    @abstractmethod
    def _evaluate(self, table: Table) -> Totals:
        """Loss and correct answers without training."""

    @abstractmethod
    def _engine_state(self) -> tuple[dict[str, Array], dict[str, Any]]:
        """The state of the optimizer and of Dropout, as arrays and as JSON values."""

    @abstractmethod
    def _load_engine_state(self, arrays: dict[str, Array], values: dict[str, Any]) -> None: ...

    def _memory(self) -> int | None:
        return None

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
            train, norms = self._train_batches(self._batches())
            validation = self._validation and self._evaluate(self._validation)
        self.epoch += 1
        train_loss, train_accuracy = self._averages(train, self._train)
        validation_loss, validation_accuracy = self._averages(validation, self._validation)
        for value in (train_loss, validation_loss, *norms.values()):
            if value is not None and not np.isfinite(value):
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
            learning_rate=self.config.optimizer.learning_rate,
            seconds=time.perf_counter() - started,
            memory_bytes=self._memory(),
            gradient_norms=norms,
        )

    def _averages(
        self, totals: Totals | None, table: Table | None
    ) -> tuple[float | None, float | None]:
        if totals is None or table is None:
            return None, None
        count = len(table.x)
        accuracy = totals.correct / count if self.task == "classification" else None
        # Back to the units of the target, which are squared in the mean squared error.
        unit = self._target_scale ** (2 if self.loss == "mse" else 1)
        return totals.loss / count * unit, accuracy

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

    def save_checkpoint(self, file: BinaryIO) -> None:
        """Save everything needed to continue as if there had been no pause."""
        engine_arrays, engine_values = self._engine_state()
        state = {
            "engine": self.engine,
            "epoch": self.epoch,
            "best_epoch": self._best_epoch,
            # JSON has no infinity.
            "best_loss": self._best_loss if self._best_weights else None,
            "shuffle_rng": self._shuffle_rng.bit_generator.state,
            "values": engine_values,
        }
        groups = {
            "weights": self.network.weights,
            "engine": engine_arrays,
            "best": self._best_weights,
        }
        arrays = {
            f"{group}/{name}": value
            for group, values in groups.items()
            for name, value in values.items()
        }
        np.savez_compressed(file, state=np.array(json.dumps(state)), **arrays)

    def load_checkpoint(self, file: BinaryIO) -> None:
        """Continue from a checkpoint of a trainer with the same network, settings and data.

        Raises ValueError if the checkpoint belongs to another engine or network.
        """
        groups: dict[str, dict[str, Array]] = {"weights": {}, "engine": {}, "best": {}}
        # Without pickle a file cannot run code when it is loaded.
        with np.load(file, allow_pickle=False) as saved:
            state = json.loads(str(saved["state"]))
            for key in saved.files:
                if key != "state":
                    group, _, name = key.partition("/")
                    groups[group][name] = saved[key]
        if state["engine"] != self.engine:
            raise ValueError(f"The checkpoint was made by another engine: {state['engine']}")
        self.network.load_weights(groups["weights"])
        self._load_engine_state(groups["engine"], state["values"])
        self._best_weights = groups["best"]
        self.epoch, self._best_epoch = state["epoch"], state["best_epoch"]
        self._best_loss = np.inf if state["best_loss"] is None else state["best_loss"]
        self._shuffle_rng.bit_generator.state = state["shuffle_rng"]
