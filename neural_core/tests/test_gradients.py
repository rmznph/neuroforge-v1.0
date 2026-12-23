"""Every hand-written derivative is compared with central differences."""

import numpy as np
import pytest
from helpers import network_spec

from neural_core import Network, activations, layers
from neural_core.autograd import numerical_gradient, relative_error
from neural_core.losses import LOSSES

TOLERANCE = 1e-6


def table(rows, columns, seed=0):
    x = np.random.default_rng(seed).normal(size=(rows, columns))
    # Rectifiers have no derivative at zero, so the points stay away from it.
    return np.where(np.abs(x) < 0.01, 0.1, x)


@pytest.mark.parametrize("training", [True, False])
@pytest.mark.parametrize(
    "layer",
    [
        layers.Linear(4, 3),
        layers.BatchNorm1D(4),
        layers.Flatten(),
        activations.ReLU(),
        activations.LeakyReLU(0.2),
        activations.Sigmoid(),
        activations.Tanh(),
        activations.GELU(),
        activations.Softmax(),
    ],
    ids=lambda layer: type(layer).__name__,
)
def test_layers(layer, training):
    x = table(5, 4)
    for value in layer.parameters.values():
        value[...] = np.random.default_rng(2).normal(size=value.shape)
    direction = np.random.default_rng(1).normal(size=layer.forward(x, training).shape)

    def loss():
        return float((layer.forward(x, training) * direction).sum())

    loss()
    from_layer = {"input": layer.backward(direction), **layer.gradients}
    for name, array in {"input": x, **layer.parameters}.items():
        assert relative_error(from_layer[name], numerical_gradient(loss, array)) < TOLERANCE, name


@pytest.mark.parametrize("name", LOSSES)
def test_losses(name):
    output = table(6, 3 if name == "cross_entropy" else 1)
    target = np.array([0, 1, 1, 0, 1, 0])
    _, gradient = LOSSES[name](output, target)
    numerical = numerical_gradient(lambda: LOSSES[name](output, target)[0], output)
    assert relative_error(gradient, numerical) < TOLERANCE


def test_whole_network():
    spec = network_spec(
        {"type": "input", "features": 4},
        {"type": "dense", "units": 6},
        {"type": "batch_norm"},
        {"type": "gelu"},
        {"type": "dropout", "rate": 0.3},
        {"type": "dense", "units": 5},
        {"type": "leaky_relu"},
        {"type": "output", "units": 3},
    )
    network = Network(spec, "classification", seed=3)
    x, y = table(8, 4), np.array([0, 1, 2, 0, 1, 2, 0, 1])
    dropout_state = network.dropout_rng.bit_generator.state

    def run():
        network.dropout_rng.bit_generator.state = dropout_state  # The same neurons each time.
        return LOSSES["cross_entropy"](network.forward(x, training=True), y)

    network.backward(run()[1])
    gradients = network.gradients
    assert gradients.keys() == network.parameters.keys()
    # The bias before BatchNorm has no effect and a zero gradient, so relative errors do not fit.
    for name, value in network.parameters.items():
        numerical = numerical_gradient(lambda: run()[0], value)
        np.testing.assert_allclose(gradients[name], numerical, atol=1e-9, err_msg=name)
