"""The network in pure NumPy."""

import numpy as np


def _softmax(x):
    exponents = np.exp(x - x.max(axis=1, keepdims=True))
    return exponents / exponents.sum(axis=1, keepdims=True)


def _gelu(x):
    return 0.5 * x * (1 + np.tanh(np.sqrt(2 / np.pi) * (x + 0.044715 * x**3)))


ACTIVATIONS = {
    "relu": lambda x: np.maximum(x, 0),
    "sigmoid": lambda x: np.exp(-np.logaddexp(0, -x)),
    "tanh": np.tanh,
    "gelu": _gelu,
    "softmax": _softmax,
}


class Network:
    def __init__(self, architecture, folder):
        with np.load(folder / "weights.npz", allow_pickle=False) as file:
            self._weights = dict(file)
        nodes = {node["id"]: node for node in architecture["nodes"]}
        following = {edge["source"]: edge["target"] for edge in architecture["edges"]}
        current = next(node["id"] for node in nodes.values() if node["type"] == "input")
        self._layers = []
        while current in following:
            current = following[current]
            self._layers.append(nodes[current])

    def __call__(self, x):
        x = x.astype(np.float64)
        for node in self._layers:
            kind = node["type"]
            if kind in {"dense", "output"}:
                x = x @ self._weight(node, "weight") + self._weight(node, "bias")
            elif kind == "batch_norm":
                spread = np.sqrt(self._weight(node, "running_variance") + node["epsilon"])
                x = (x - self._weight(node, "running_mean")) / spread
                x = x * self._weight(node, "weight") + self._weight(node, "bias")
            elif kind == "leaky_relu":
                x = np.where(x > 0, x, x * node["slope"])
            elif kind in ACTIVATIONS:
                x = ACTIVATIONS[kind](x)
            # Dropout and flatten change nothing in predictions for tables.
        return x

    def _weight(self, node, name):
        return self._weights[f"{node['id']}.{name}"]
