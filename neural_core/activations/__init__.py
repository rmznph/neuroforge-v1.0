"""Activation functions and their derivatives."""

import numpy as np

from neural_core.layers.base import Layer
from neural_core.tensor import Array, sigmoid, softmax


class ReLU(Layer):
    """max(0, x)"""

    def forward(self, x: Array, training: bool) -> Array:
        self._positive = x > 0
        return x * self._positive

    def backward(self, gradient: Array) -> Array:
        return gradient * self._positive


class LeakyReLU(Layer):
    """x for positive values, slope * x for the others."""

    def __init__(self, slope: float = 0.01):
        super().__init__()
        self._slope = slope

    def forward(self, x: Array, training: bool) -> Array:
        self._derivative = np.where(x > 0, 1.0, self._slope)
        return x * self._derivative

    def backward(self, gradient: Array) -> Array:
        return gradient * self._derivative


class Sigmoid(Layer):
    """s(x) = 1 / (1 + e^-x),  s' = s (1 - s)"""

    def forward(self, x: Array, training: bool) -> Array:
        self._output = sigmoid(x)
        return self._output

    def backward(self, gradient: Array) -> Array:
        return gradient * self._output * (1 - self._output)


class Tanh(Layer):
    """tanh' = 1 - tanh^2"""

    def forward(self, x: Array, training: bool) -> Array:
        self._output = np.tanh(x)
        return self._output

    def backward(self, gradient: Array) -> Array:
        return gradient * (1 - self._output**2)


class GELU(Layer):
    """x * P(X < x) for a normal X, with the tanh approximation of the probability.

    NumPy has no error function, which the exact formula needs. The difference is below 0.001.
    PyTorch calls this variant `approximate="tanh"`.
    """

    def forward(self, x: Array, training: bool) -> Array:
        scale = np.sqrt(2 / np.pi)
        tanh = np.tanh(scale * (x + 0.044715 * x**3))
        probability = 0.5 * (1 + tanh)
        slope = 0.5 * (1 - tanh**2) * scale * (1 + 3 * 0.044715 * x**2)
        self._derivative = probability + x * slope
        return x * probability

    def backward(self, gradient: Array) -> Array:
        return gradient * self._derivative


class Softmax(Layer):
    """p_i = e^x_i / sum of e^x_j,  dp_i/dx_j = p_i ((i == j) - p_j)"""

    def forward(self, x: Array, training: bool) -> Array:
        self._output = softmax(x)
        return self._output

    def backward(self, gradient: Array) -> Array:
        p = self._output
        return p * (gradient - (gradient * p).sum(axis=1, keepdims=True))
