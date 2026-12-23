"""Training settings and results in the form that both engines share."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from neural_spec.architecture import Architecture, Output, Task

Loss = Literal["cross_entropy", "bce_with_logits", "mse", "mae"]


class _Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class _Optimizer(_Settings):
    learning_rate: float = Field(gt=0, le=10)
    # L2 penalty that is added to the gradient, as in PyTorch.
    weight_decay: float = Field(default=0, ge=0, le=1)


class SGD(_Optimizer):
    type: Literal["sgd"] = "sgd"
    learning_rate: float = Field(default=0.01, gt=0, le=10)


class Momentum(_Optimizer):
    type: Literal["momentum"] = "momentum"
    learning_rate: float = Field(default=0.01, gt=0, le=10)
    momentum: float = Field(default=0.9, gt=0, lt=1)


class Adam(_Optimizer):
    type: Literal["adam"] = "adam"
    learning_rate: float = Field(default=0.001, gt=0, le=10)
    beta1: float = Field(default=0.9, ge=0, lt=1)
    beta2: float = Field(default=0.999, ge=0, lt=1)
    epsilon: float = Field(default=1e-8, gt=0, le=0.1)


Optimizer = Annotated[SGD | Momentum | Adam, Field(discriminator="type")]


class TrainingConfig(_Settings):
    epochs: int = Field(default=100, ge=1, le=10_000)
    batch_size: int = Field(default=32, ge=1, le=100_000)
    optimizer: Optimizer = Adam()
    # None means the usual loss for the task.
    loss: Loss | None = None
    seed: int = Field(default=42, ge=0, lt=2**32)
    # Stop after this many epochs without a lower validation loss and return to the best weights.
    early_stopping: int | None = Field(default=None, ge=1, le=10_000)


class EpochResult(BaseModel):
    """What an engine reports after every epoch. Accuracy is None for regression."""

    epoch: int
    train_loss: float
    train_accuracy: float | None
    validation_loss: float | None
    validation_accuracy: float | None
    learning_rate: float
    seconds: float
    # The most memory taken on the graphics card so far. None when the processor is used.
    memory_bytes: int | None = None
    # Average length of the gradient for every trainable parameter, like "node-2.weight".
    gradient_norms: dict[str, float]


def resolve_loss(architecture: Architecture, task: Task, loss: Loss | None) -> Loss:
    """The loss to train with. Raises ValueError if the chosen one does not fit the network."""
    units = next(node.units for node in architecture.nodes if isinstance(node, Output))
    allowed: tuple[Loss, ...]
    if task == "regression":
        allowed = ("mse", "mae")
    elif units == 1:
        allowed = ("bce_with_logits",)
    else:
        allowed = ("cross_entropy",)
    if loss is None:
        return allowed[0]
    if loss not in allowed:
        raise ValueError(f"Loss {loss} does not fit this network, use {' or '.join(allowed)}")
    return loss
