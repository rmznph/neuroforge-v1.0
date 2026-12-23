"""Numerically stable operations on NumPy arrays."""

import numpy as np

Array = np.ndarray


def sigmoid(x: Array) -> Array:
    # exp never gets a positive argument, so it cannot overflow.
    positive = x >= 0
    exponent = np.exp(np.where(positive, -x, x))
    return np.where(positive, 1, exponent) / (1 + exponent)


def log_softmax(x: Array) -> Array:
    shifted = x - x.max(axis=1, keepdims=True)
    return shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))


def softmax(x: Array) -> Array:
    return np.exp(log_softmax(x))
