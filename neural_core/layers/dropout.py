import numpy as np

from neural_core.layers.base import Layer
from neural_core.tensor import Array


class Dropout(Layer):
    """Zeroes random values in training and scales the rest, so that the average stays the same."""

    def __init__(self, rate: float, rng: np.random.Generator):
        super().__init__()
        self._rate = rate
        self._rng = rng

    def forward(self, x: Array, training: bool) -> Array:
        if not training or self._rate == 0:
            self._mask = None
            return x
        keep = 1 - self._rate
        self._mask = (self._rng.random(x.shape) < keep) / keep
        return x * self._mask

    def backward(self, gradient: Array) -> Array:
        return gradient if self._mask is None else gradient * self._mask
