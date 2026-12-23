"""Values that can be checked by hand, and behaviour at the limits."""

import numpy as np
import pytest

from neural_core import activations, layers
from neural_core.losses import bce_with_logits, cross_entropy, mae, mse
from neural_core.optimizers import SGD, Adam, Momentum
from neural_core.tensor import sigmoid, softmax
from neural_spec import training as spec

X = np.array([[-2.0, 0.0, 2.0]])


@pytest.mark.parametrize(
    ("layer", "expected"),
    [
        (activations.ReLU(), [0, 0, 2]),
        (activations.LeakyReLU(0.1), [-0.2, 0, 2]),
        (activations.Sigmoid(), [0.119203, 0.5, 0.880797]),
        (activations.Tanh(), [-0.964028, 0, 0.964028]),
        (activations.GELU(), [-0.0454, 0, 1.9546]),
        (activations.Softmax(), [0.015876, 0.117310, 0.866814]),
    ],
)
def test_activations(layer, expected):
    np.testing.assert_allclose(layer.forward(X, False)[0], expected, atol=5e-5)


def test_linear():
    layer = layers.Linear(2, 1, np.random.default_rng(0))
    layer.parameters["weight"][:] = [[2], [3]]
    layer.parameters["bias"][:] = 1
    assert layer.forward(np.array([[1.0, 1.0], [0.0, 2.0]]), False).tolist() == [[6], [7]]


def test_losses():
    output, target = np.array([[1.0], [3.0]]), np.array([0.0, 0.0])
    assert mse(output, target)[0] == 5
    assert mae(output, target)[0] == 2
    assert cross_entropy(np.zeros((2, 4)), np.array([0, 3]))[0] == pytest.approx(np.log(4))
    assert bce_with_logits(np.zeros((2, 1)), np.array([0, 1]))[0] == pytest.approx(np.log(2))


def test_huge_values_stay_finite():
    huge = np.array([[-1e4, 1e4]])
    with np.errstate(over="raise", invalid="raise", divide="raise"):
        assert softmax(huge).tolist() == [[0, 1]]
        assert sigmoid(huge).tolist() == [[0, 1]]
        assert cross_entropy(huge, np.array([0]))[0] == pytest.approx(2e4)
        assert bce_with_logits(huge.T, np.array([1, 0]))[0] == pytest.approx(1e4)


def test_dropout():
    layer = layers.Dropout(0.25, np.random.default_rng(0))
    x = np.ones((200, 200))
    dropped = layer.forward(x, True)
    assert np.mean(dropped == 0) == pytest.approx(0.25, abs=0.01)
    assert dropped.mean() == pytest.approx(1, abs=0.01)
    assert np.array_equal(layer.backward(x), dropped)
    assert layer.forward(x, False) is x


def test_batch_norm():
    layer = layers.BatchNorm1D(2, momentum=1)
    x = np.random.default_rng(0).normal([5, -3], [2, 10], (100, 2))
    output = layer.forward(x, True)
    np.testing.assert_allclose(output.mean(axis=0), 0, atol=1e-9)
    np.testing.assert_allclose(output.std(axis=0), 1, atol=1e-4)
    # With momentum 1 the accumulated statistics are those of the last batch.
    np.testing.assert_allclose(layer.buffers["running_mean"], x.mean(axis=0))
    np.testing.assert_allclose(layer.forward(x, False), output, rtol=0.02)
    with pytest.raises(ValueError, match="two rows"):
        layer.forward(x[:1], True)


@pytest.mark.parametrize(
    ("optimizer", "expected"),
    [
        (SGD(spec.SGD(learning_rate=0.1)), [0.8, 0.6]),
        (Momentum(spec.Momentum(learning_rate=0.1, momentum=0.5)), [0.8, 0.5]),
        # With a constant gradient every step of Adam equals the learning rate.
        (Adam(spec.Adam(learning_rate=0.1)), [0.9, 0.8]),
    ],
)
def test_optimizers(optimizer, expected):
    parameters = {"w": np.array([1.0])}
    values = []
    for _ in range(2):
        optimizer.step(parameters, {"w": np.array([2.0])})
        values.append(parameters["w"][0])
    np.testing.assert_allclose(values, expected, atol=1e-7)


def test_weight_decay_pulls_to_zero():
    parameters = {"w": np.array([1.0])}
    SGD(spec.SGD(learning_rate=0.1, weight_decay=0.5)).step(parameters, {"w": np.array([0.0])})
    assert parameters["w"][0] == pytest.approx(0.95)
