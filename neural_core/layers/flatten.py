from neural_core.layers.base import Layer
from neural_core.tensor import Array


class Flatten(Layer):
    """Turns every example into one row of numbers."""

    def forward(self, x: Array, training: bool) -> Array:
        self._shape = x.shape
        return x.reshape(len(x), -1)

    def backward(self, gradient: Array) -> Array:
        return gradient.reshape(self._shape)
