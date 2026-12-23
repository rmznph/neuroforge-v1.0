import numpy as np

from neural_core.layers.base import Layer
from neural_core.tensor import Array


class Linear(Layer):
    """Z = XW + b."""

    def __init__(self, inputs: int, outputs: int):
        super().__init__()
        # The network replaces the zeros with the initial weights.
        self.parameters = {"weight": np.zeros((inputs, outputs)), "bias": np.zeros(outputs)}

    def forward(self, x: Array, training: bool) -> Array:
        self._x = x
        return x @ self.parameters["weight"] + self.parameters["bias"]

    def backward(self, gradient: Array) -> Array:
        # dL/dW = X^T dL/dZ,  dL/db = sum of dL/dZ over the rows,  dL/dX = dL/dZ W^T
        self.gradients = {"weight": self._x.T @ gradient, "bias": gradient.sum(axis=0)}
        return gradient @ self.parameters["weight"].T
