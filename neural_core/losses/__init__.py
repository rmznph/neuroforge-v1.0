"""Loss functions.

Each takes the output of the network with shape (rows, units) and one target per row.
It returns the average loss and its gradient with respect to the output.
"""

from collections.abc import Callable

import numpy as np

from neural_core.tensor import Array, log_softmax, sigmoid

LossFunction = Callable[[Array, Array], tuple[float, Array]]


def mse(output: Array, target: Array) -> tuple[float, Array]:
    """Mean of (output - target)^2."""
    error = output - target.reshape(output.shape)
    return float(np.mean(error**2)), 2 * error / error.size


def mae(output: Array, target: Array) -> tuple[float, Array]:
    """Mean of |output - target|."""
    error = output - target.reshape(output.shape)
    return float(np.mean(np.abs(error))), np.sign(error) / error.size


def cross_entropy(output: Array, target: Array) -> tuple[float, Array]:
    """-log(p of the right class). The output holds logits, the target holds class numbers."""
    rows = np.arange(len(output))
    log_p = log_softmax(output)
    # The derivatives of the logarithm and of softmax together give p - y.
    gradient = np.exp(log_p)
    gradient[rows, target] -= 1
    return float(-log_p[rows, target].mean()), gradient / len(output)


def bce_with_logits(output: Array, target: Array) -> tuple[float, Array]:
    """-y log(p) - (1 - y) log(1 - p), where p = sigmoid(output) and y is 0 or 1."""
    y = target.reshape(output.shape)
    # The same formula rewritten so that large outputs cause neither overflow nor log(0).
    loss = np.maximum(output, 0) - output * y + np.log1p(np.exp(-np.abs(output)))
    return float(loss.mean()), (sigmoid(output) - y) / output.size


LOSSES: dict[str, LossFunction] = {
    "mse": mse,
    "mae": mae,
    "cross_entropy": cross_entropy,
    "bce_with_logits": bce_with_logits,
}
