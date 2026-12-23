"""Training with PyTorch. The order of epochs and batches is in the base class."""

from collections.abc import Callable, Iterator
from typing import Any

import numpy as np
import torch
from torch import Tensor
from torch.nn import functional as F

from neural_spec import Architecture, BaseTrainer, Table, Task, Totals, TrainingConfig
from neural_spec.training import Adam, Momentum, Optimizer
from pytorch_engine.models import Network
from pytorch_engine.training.device import Device, resolve_device

LOSSES: dict[str, Callable[[Tensor, Tensor], Tensor]] = {
    "mse": lambda output, y: F.mse_loss(output[:, 0], y),
    "mae": lambda output, y: F.l1_loss(output[:, 0], y),
    "cross_entropy": F.cross_entropy,
    "bce_with_logits": lambda output, y: F.binary_cross_entropy_with_logits(
        output[:, 0], y.to(output.dtype)
    ),
}


def _build_optimizer(settings: Optimizer, parameters: list[Tensor]) -> torch.optim.Optimizer:
    common = {"lr": settings.learning_rate, "weight_decay": settings.weight_decay}
    if isinstance(settings, Adam):
        betas = (settings.beta1, settings.beta2)
        return torch.optim.Adam(parameters, betas=betas, eps=settings.epsilon, **common)
    momentum = settings.momentum if isinstance(settings, Momentum) else 0
    return torch.optim.SGD(parameters, momentum=momentum, **common)


def _count_correct(output: Tensor, y: Tensor) -> Tensor:
    predicted = output[:, 0] > 0 if output.shape[1] == 1 else output.argmax(dim=1)
    return (predicted == y).sum()


class Trainer(BaseTrainer):
    engine = "pytorch"
    network: Network

    def __init__(
        self,
        architecture: Architecture,
        task: Task,
        config: TrainingConfig,
        train: Table,
        validation: Table | None = None,
        device: Device = "auto",
        dtype: torch.dtype = torch.float32,
    ):
        super().__init__(architecture, task, config, train, validation)
        self.device = resolve_device(device)
        if self.device.type == "cuda":
            torch.cuda.reset_peak_memory_stats(self.device)
        self.network = Network(architecture, task, config.seed, self.device, dtype)
        self._loss = LOSSES[self.loss]
        self._parameters = self.network.parameters
        self._optimizer = _build_optimizer(config.optimizer, list(self._parameters.values()))
        # The tables stay on the device, so that batches need no copying from the main memory.
        self._train_tensors = self._to_tensors(self._train)
        self._validation_tensors = self._validation and self._to_tensors(self._validation)

    def _to_tensors(self, table: Table) -> tuple[Tensor, Tensor]:
        target_type = self.network.dtype if self.task == "regression" else torch.int64
        return (
            torch.as_tensor(table.x, dtype=self.network.dtype, device=self.device),
            torch.as_tensor(table.y, dtype=target_type, device=self.device),
        )

    def _train_batches(self, batches: Iterator[np.ndarray]) -> tuple[Totals, dict[str, float]]:
        x_all, y_all = self._train_tensors
        parameters = list(self._parameters.values())
        # Sums stay on the device: reading them after every batch would slow a graphics card down.
        total_loss = torch.zeros((), dtype=torch.float64, device=self.device)
        correct = torch.zeros((), dtype=torch.int64, device=self.device)
        norms = torch.zeros(len(parameters), dtype=torch.float64, device=self.device)
        steps = 0
        self.network.module.train()
        for rows in batches:
            index = torch.from_numpy(rows).to(self.device)
            x, y = x_all[index], y_all[index]
            output = self.network.module(x)
            loss = self._loss(output, y)
            self._optimizer.zero_grad()
            loss.backward()
            norms += torch.stack([value.grad.norm() for value in parameters])
            self._optimizer.step()

            total_loss += loss.detach() * len(rows)
            correct += _count_correct(output, y)
            steps += 1
        averages = (norms / steps).tolist()
        return (
            Totals(total_loss.item(), int(correct)),
            dict(zip(self._parameters, averages, strict=True)),
        )

    def _evaluate(self, table: Table) -> Totals:
        tensors = self._validation_tensors if table is self._validation else None
        x, y = tensors or self._to_tensors(table)
        output = self.network.evaluate(x)
        return Totals(self._loss(output, y).item() * len(y), int(_count_correct(output, y)))

    def _memory(self) -> int | None:
        if self.device.type != "cuda":
            return None
        return torch.cuda.max_memory_allocated(self.device)

    def _engine_state(self) -> tuple[dict[str, np.ndarray], dict[str, Any]]:
        arrays = {"dropout_rng": self.network.dropout_rng.get_state().numpy()}
        for index, state in self._optimizer.state_dict()["state"].items():
            for key, value in state.items():
                # SGD without momentum has nothing to remember and stores None.
                if value is not None:
                    arrays[f"{index}/{key}"] = value.cpu().numpy()
        return arrays, {"device": self.device.type}

    def _load_engine_state(self, arrays: dict[str, np.ndarray], values: dict[str, Any]) -> None:
        if values["device"] == self.device.type:
            self.network.dropout_rng.set_state(torch.from_numpy(arrays["dropout_rng"]))
        # Otherwise the random numbers of Dropout start anew: devices generate them differently.
        states: dict[int, dict[str, Tensor]] = {}
        for name, value in arrays.items():
            index, _, key = name.partition("/")
            if key:
                states.setdefault(int(index), {})[key] = torch.as_tensor(value)
        self._optimizer.load_state_dict({**self._optimizer.state_dict(), "state": states})
