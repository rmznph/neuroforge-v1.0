"""Optimizers. They change the parameters in place.

The formulas, weight decay included, are the ones PyTorch uses.
"""

import numpy as np

from neural_core.tensor import Array
from neural_spec import training as spec

Arrays = dict[str, Array]


class Optimizer:
    """`state` holds what the optimizer remembers between steps, so it can be saved."""

    def __init__(self, settings: spec.SGD | spec.Momentum | spec.Adam):
        self.learning_rate = settings.learning_rate
        self._weight_decay = settings.weight_decay
        self.state: Arrays = {}

    def step(self, parameters: Arrays, gradients: Arrays) -> None:
        for name, value in parameters.items():
            gradient = gradients[name] + self._weight_decay * value
            value -= self.learning_rate * self._direction(name, gradient)

    def _direction(self, name: str, gradient: Array) -> Array:
        raise NotImplementedError

    def _remembered(self, name: str, like: Array) -> Array:
        return self.state.setdefault(name, np.zeros_like(like))


class SGD(Optimizer):
    """w = w - lr * g"""

    def _direction(self, name: str, gradient: Array) -> Array:
        return gradient


class Momentum(Optimizer):
    """v = m * v + g,  w = w - lr * v"""

    def __init__(self, settings: spec.Momentum):
        super().__init__(settings)
        self._momentum = settings.momentum

    def _direction(self, name: str, gradient: Array) -> Array:
        velocity = self._remembered(f"{name}.velocity", gradient)
        velocity *= self._momentum
        velocity += gradient
        return velocity


class Adam(Optimizer):
    """Momentum divided by the typical size of the gradient, separately for every weight."""

    def __init__(self, settings: spec.Adam):
        super().__init__(settings)
        self._beta1, self._beta2 = settings.beta1, settings.beta2
        self._epsilon = settings.epsilon

    def step(self, parameters: Arrays, gradients: Arrays) -> None:
        self._remembered("step", np.zeros(()))[...] += 1
        super().step(parameters, gradients)

    def _direction(self, name: str, gradient: Array) -> Array:
        mean = self._remembered(f"{name}.mean", gradient)
        square = self._remembered(f"{name}.square", gradient)
        mean += (1 - self._beta1) * (gradient - mean)
        square += (1 - self._beta2) * (gradient**2 - square)
        # Both averages start from zero. Without this correction the first steps would be off.
        step = float(self.state["step"])
        mean_corrected = mean / (1 - self._beta1**step)
        square_corrected = square / (1 - self._beta2**step)
        return mean_corrected / (np.sqrt(square_corrected) + self._epsilon)


OPTIMIZERS: dict[str, type[Optimizer]] = {"sgd": SGD, "momentum": Momentum, "adam": Adam}
