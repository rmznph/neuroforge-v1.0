"""Initial weights. Both engines start from the same ones, so their results can be compared.

Weights are arrays by names like "node-2.weight". A dense layer keeps them as (inputs, units).
"""

import numpy as np

from neural_spec.analysis import layer_chain
from neural_spec.architecture import Architecture, Node, Task

Weights = dict[str, np.ndarray]

RECTIFIERS = {"relu", "leaky_relu", "gelu"}


def _next_activation(chain: list[Node]) -> str | None:
    """The activation that the output of a dense layer goes to, possibly through BatchNorm."""
    for node in chain:
        if node.type in {"dense", "output"}:
            return None
        if node.type not in {"dropout", "batch_norm", "flatten"}:
            return node.type
    return None


def initial_weights(architecture: Architecture, task: Task, seed: int) -> Weights:
    """Raises ValueError if the network has errors."""
    rng = np.random.default_rng([seed, 0])
    chain = layer_chain(architecture, task)
    size = chain[0].features
    weights: Weights = {}
    for index, node in enumerate(chain[1:], start=1):
        if node.type in {"dense", "output"}:
            # Glorot initialisation keeps the scale of signals and gradients through the layers.
            # Rectifiers lose about half of the signal, a larger start makes up for it.
            gain = np.sqrt(2) if _next_activation(chain[index + 1 :]) in RECTIFIERS else 1.0
            limit = gain * np.sqrt(6 / (size + node.units))
            weights[f"{node.id}.weight"] = rng.uniform(-limit, limit, (size, node.units))
            weights[f"{node.id}.bias"] = np.zeros(node.units)
            size = node.units
        elif node.type == "batch_norm":
            weights[f"{node.id}.weight"] = np.ones(size)
            weights[f"{node.id}.bias"] = np.zeros(size)
            weights[f"{node.id}.running_mean"] = np.zeros(size)
            weights[f"{node.id}.running_variance"] = np.ones(size)
    return weights


def check_weights(own: Weights, new: Weights) -> None:
    """Raises ValueError if `new` cannot replace `own`."""
    if own.keys() != new.keys():
        raise ValueError("The weights belong to another network")
    for name, value in own.items():
        if value.shape != new[name].shape:
            raise ValueError(f"Wrong shape of {name}: {new[name].shape}")
