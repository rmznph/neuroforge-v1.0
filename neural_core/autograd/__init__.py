"""Checking hand-written gradients against numerical ones."""

from collections.abc import Callable

import numpy as np

from neural_core.tensor import Array


def numerical_gradient(function: Callable[[], float], x: Array, step: float = 1e-5) -> Array:
    """The gradient of `function` with respect to `x`, by central differences.

    `x` is changed in place and restored, so the function must read this very array.
    """
    gradient = np.zeros_like(x)
    for index in np.ndindex(x.shape):
        original = x[index]
        x[index] = original + step
        above = function()
        x[index] = original - step
        below = function()
        x[index] = original
        gradient[index] = (above - below) / (2 * step)
    return gradient


def relative_error(first: Array, second: Array) -> float:
    """The largest difference compared with the size of the gradients."""
    scale = max(np.abs(first).max(), np.abs(second).max(), 1e-8)
    return float(np.abs(first - second).max() / scale)
