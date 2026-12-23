import numpy as np

from neural_core.layers.base import Layer
from neural_core.tensor import Array


class BatchNorm1D(Layer):
    """Brings every column to mean 0 and variance 1, then applies a trainable scale and shift.

    Training uses the statistics of the batch, prediction uses the accumulated ones.
    """

    def __init__(self, size: int, momentum: float = 0.1, epsilon: float = 1e-5):
        super().__init__()
        self._momentum = momentum
        self._epsilon = epsilon
        self.parameters = {"weight": np.ones(size), "bias": np.zeros(size)}
        self.buffers = {"running_mean": np.zeros(size), "running_variance": np.ones(size)}

    def forward(self, x: Array, training: bool) -> Array:
        self._training = training
        if training:
            count = len(x)
            if count < 2:
                raise ValueError("BatchNorm needs at least two rows in a batch")
            mean, variance = x.mean(axis=0), x.var(axis=0)
            # The accumulated variance is unbiased, as in PyTorch.
            self._accumulate("running_mean", mean)
            self._accumulate("running_variance", variance * count / (count - 1))
        else:
            mean, variance = self.buffers["running_mean"], self.buffers["running_variance"]
        self._scale = 1 / np.sqrt(variance + self._epsilon)
        self._normalised = (x - mean) * self._scale
        return self._normalised * self.parameters["weight"] + self.parameters["bias"]

    def _accumulate(self, name: str, value: Array) -> None:
        self.buffers[name] += self._momentum * (value - self.buffers[name])

    def backward(self, gradient: Array) -> Array:
        z = self._normalised
        self.gradients = {"weight": (gradient * z).sum(axis=0), "bias": gradient.sum(axis=0)}
        inner = gradient * self.parameters["weight"]
        if self._training:
            # The mean and the variance also depend on the input. These terms are their share.
            inner = inner - inner.mean(axis=0) - z * (inner * z).mean(axis=0)
        return inner * self._scale
