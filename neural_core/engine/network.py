"""A network built from its architecture."""

import numpy as np

from neural_core import activations, layers
from neural_core.tensor import Array, sigmoid, softmax
from neural_spec import Architecture, Node, Task, layer_chain

EVALUATION_ROWS = 4096
Random = np.random.Generator

RECTIFIERS = {"relu", "leaky_relu", "gelu"}


def _build_layer(
    node: Node,
    size: int,
    activation: str | None,
    init: np.random.Generator,
    drop: np.random.Generator,
) -> layers.Layer:
    match node.type:
        case "dense" | "output":
            # Rectifiers lose about half of the signal, a larger start makes up for it.
            gain = np.sqrt(2) if activation in RECTIFIERS else 1.0
            return layers.Linear(size, node.units, init, gain)
        case "dropout":
            return layers.Dropout(node.rate, drop)
        case "batch_norm":
            return layers.BatchNorm1D(size, node.momentum, node.epsilon)
        case "flatten":
            return layers.Flatten()
        case "relu":
            return activations.ReLU()
        case "leaky_relu":
            return activations.LeakyReLU(node.slope)
        case "sigmoid":
            return activations.Sigmoid()
        case "tanh":
            return activations.Tanh()
        case "gelu":
            return activations.GELU()
        case "softmax":
            return activations.Softmax()
    raise ValueError(f"Unknown block type: {node.type}")


def _next_activation(chain: list[Node]) -> str | None:
    """The activation that the output of a dense layer goes to, possibly through BatchNorm."""
    for node in chain:
        if node.type in {"dense", "output"}:
            return None
        if node.type not in {"dropout", "batch_norm", "flatten"}:
            return node.type
    return None


class Network:
    def __init__(self, architecture: Architecture, task: Task, seed: int = 0):
        """Raises ValueError if the architecture has errors."""
        self.task = task
        init, self.dropout_rng = np.random.default_rng(seed).spawn(2)
        chain = layer_chain(architecture, task)
        size = chain[0].features
        self.layers: dict[str, layers.Layer] = {}
        for index, node in enumerate(chain[1:], start=1):
            activation = _next_activation(chain[index + 1 :])
            self.layers[node.id] = _build_layer(node, size, activation, init, self.dropout_rng)
            size = getattr(node, "units", size)

    def forward(self, x: Array, training: bool = False) -> Array:
        for layer in self.layers.values():
            x = layer.forward(x, training)
        return x

    def backward(self, gradient: Array) -> Array:
        """Fill the gradients of all layers, given the gradient of the loss by the output."""
        for layer in reversed(self.layers.values()):
            gradient = layer.backward(gradient)
        return gradient

    def _collect(self, kind: str) -> dict[str, Array]:
        return {
            f"{node_id}.{name}": value
            for node_id, layer in self.layers.items()
            for name, value in getattr(layer, kind).items()
        }

    @property
    def parameters(self) -> dict[str, Array]:
        """Trainable arrays by names like "node-2.weight". They are the arrays themselves."""
        return self._collect("parameters")

    @property
    def gradients(self) -> dict[str, Array]:
        return self._collect("gradients")

    @property
    def weights(self) -> dict[str, Array]:
        """Everything that must be saved to restore the network."""
        return {**self.parameters, **self._collect("buffers")}

    def load_weights(self, weights: dict[str, Array]) -> None:
        own = self.weights
        if own.keys() != weights.keys():
            raise ValueError("The weights belong to another network")
        for name, value in own.items():
            if value.shape != weights[name].shape:
                raise ValueError(f"Wrong shape of {name}: {weights[name].shape}")
        for name, value in own.items():
            value[...] = weights[name]

    def output(self, x: Array) -> Array:
        """The raw output: logits or predicted values. Large tables are processed in parts."""
        parts = range(0, len(x), EVALUATION_ROWS)
        return np.concatenate([self.forward(x[i : i + EVALUATION_ROWS]) for i in parts])

    def predict(self, x: Array) -> Array:
        """Class numbers for classification, values for regression."""
        return to_prediction(self.output(x), self.task)

    def probabilities(self, x: Array) -> Array:
        """The probability of every class. Rows add up to 1."""
        if self.task != "classification":
            raise ValueError("Only classification has probabilities")
        logits = self.output(x)
        if logits.shape[1] == 1:
            return np.hstack([sigmoid(-logits), sigmoid(logits)])
        return softmax(logits)


def to_prediction(output: Array, task: Task) -> Array:
    if task == "regression":
        return output[:, 0]
    if output.shape[1] == 1:
        return (output[:, 0] > 0).astype(np.int64)
    return output.argmax(axis=1)
