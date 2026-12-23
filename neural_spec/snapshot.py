"""A small picture of a network for the screen: some neurons of every layer with real numbers.

A large layer is thinned out evenly, so a picture stays small whatever the network is.
"""

import math
from collections.abc import Mapping
from typing import Any

import numpy as np
from pydantic import BaseModel

from neural_spec.architecture import Node

SHOWN_NEURONS = 10


class LayerSnapshot(BaseModel):
    """The input, a dense layer or the output."""

    id: str
    size: int
    # Numbers of the shown neurons. The lists below follow the same order.
    neurons: list[int]
    # What leaves the neurons for one row of data, after the activation of the layer.
    values: list[float] | None = None
    # The input has neither biases nor weights.
    biases: list[float] | None = None
    # One list per shown neuron of the previous layer.
    weights: list[list[float]] | None = None


class Snapshot(BaseModel):
    layers: list[LayerSnapshot]


def shown_neurons(size: int) -> list[int]:
    """All neurons of a small layer, or evenly spread ones with the first and the last."""
    if size <= SHOWN_NEURONS:
        return list(range(size))
    # Half up, the same as Math.round in the browser.
    last = SHOWN_NEURONS - 1
    return [math.floor(i * (size - 1) / last + 0.5) for i in range(SHOWN_NEURONS)]


def _short(values: Any) -> list[float]:
    """Four digits are enough to look at. JSON has no infinity."""
    return [float(f"{value:.4g}") if math.isfinite(value) else 0.0 for value in values.tolist()]


def take_snapshot(
    chain: list[Node], weights: Mapping[str, Any], trace: Mapping[str, np.ndarray] | None = None
) -> Snapshot:
    """`weights` may be NumPy arrays or tensors: only the shown part of them is copied.

    `trace` is the output of every block for one row, with the input under its own id.
    """
    layers: list[LayerSnapshot] = []
    for node in chain:
        if node.type in {"input", "dense", "output"}:
            size = node.features if node.type == "input" else node.units
            layer = LayerSnapshot(id=node.id, size=size, neurons=shown_neurons(size))
            if node.type != "input":
                matrix, bias = weights[f"{node.id}.weight"], weights[f"{node.id}.bias"]
                layer.biases = _short(bias[layer.neurons])
                rows = matrix[layers[-1].neurons][:, layer.neurons]
                layer.weights = [_short(row) for row in rows]
            layers.append(layer)
        if trace is not None:
            # The blocks after a layer change its signal, so the last of them counts.
            layers[-1].values = _short(trace[node.id][layers[-1].neurons])
    return Snapshot(layers=layers)
