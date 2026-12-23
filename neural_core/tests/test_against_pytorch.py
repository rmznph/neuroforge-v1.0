"""The same network, weights and batches must give the same numbers as PyTorch."""

import numpy as np
import pytest
from helpers import network_spec

from neural_core import Network
from neural_core.losses import LOSSES
from neural_core.optimizers import OPTIMIZERS
from neural_spec import training as spec

torch = pytest.importorskip("torch")
F = torch.nn.functional

TORCH_LOSSES = {
    "mse": lambda output, y: F.mse_loss(output[:, 0], y.double()),
    "mae": lambda output, y: F.l1_loss(output[:, 0], y.double()),
    "bce_with_logits": lambda output, y: F.binary_cross_entropy_with_logits(
        output[:, 0], y.double()
    ),
    "cross_entropy": F.cross_entropy,
}

ACTIVATIONS = {
    "relu": torch.nn.ReLU,
    "leaky_relu": torch.nn.LeakyReLU,
    "gelu": lambda: torch.nn.GELU(approximate="tanh"),
    "tanh": torch.nn.Tanh,
    "sigmoid": torch.nn.Sigmoid,
    "softmax": lambda: torch.nn.Softmax(dim=1),
}

# The bias before BatchNorm has a zero gradient, so only rounding errors reach Adam there.
# With weight decay and a tiny epsilon they grow and differ, hence the large epsilon.
OPTIMIZER_PAIRS = [
    (
        spec.SGD(learning_rate=0.05, weight_decay=0.01),
        lambda p: torch.optim.SGD(p, lr=0.05, weight_decay=0.01),
    ),
    (
        spec.Momentum(learning_rate=0.05, momentum=0.8, weight_decay=0.01),
        lambda p: torch.optim.SGD(p, lr=0.05, momentum=0.8, weight_decay=0.01),
    ),
    (
        spec.Adam(learning_rate=0.01, beta1=0.8, beta2=0.99, epsilon=1e-3, weight_decay=0.01),
        lambda p: torch.optim.Adam(p, lr=0.01, betas=(0.8, 0.99), eps=1e-3, weight_decay=0.01),
    ),
]


def compare(activation, loss, settings, create_optimizer):
    units = 3 if loss == "cross_entropy" else 1
    task = "regression" if loss in {"mse", "mae"} else "classification"
    ours = Network(
        network_spec(
            {"type": "input", "features": 4},
            {"type": "dense", "units": 8},
            {"type": "batch_norm", "momentum": 0.2, "epsilon": 1e-4},
            {"type": activation},
            {"type": "output", "units": units},
        ),
        task,
    )
    theirs = torch.nn.Sequential(
        torch.nn.Linear(4, 8),
        torch.nn.BatchNorm1d(8, momentum=0.2, eps=1e-4),
        ACTIVATIONS[activation](),
        torch.nn.Linear(8, units),
    ).double()
    # PyTorch stores the weights of a linear layer transposed.
    pairs = [
        ("n1.weight", theirs[0].weight, True),
        ("n1.bias", theirs[0].bias, False),
        ("n2.weight", theirs[1].weight, False),
        ("n2.bias", theirs[1].bias, False),
        ("n2.running_mean", theirs[1].running_mean, False),
        ("n2.running_variance", theirs[1].running_var, False),
        ("n4.weight", theirs[3].weight, True),
        ("n4.bias", theirs[3].bias, False),
    ]
    with torch.no_grad():
        for name, tensor, transposed in pairs:
            value = ours.weights[name]
            tensor.copy_(torch.from_numpy(value.T if transposed else value))

    our_optimizer = OPTIMIZERS[settings.type](settings)
    their_optimizer = create_optimizer(theirs.parameters())
    rng = np.random.default_rng(0)
    for _ in range(30):
        x, y = rng.normal(size=(16, 4)), rng.integers(0, max(units, 2), 16)
        our_loss, gradient = LOSSES[loss](ours.forward(x, training=True), y)
        ours.backward(gradient)
        our_optimizer.step(ours.parameters, ours.gradients)

        their_loss = TORCH_LOSSES[loss](theirs(torch.from_numpy(x)), torch.from_numpy(y))
        their_optimizer.zero_grad()
        their_loss.backward()
        their_optimizer.step()
        assert our_loss == pytest.approx(their_loss.item(), rel=1e-9)

    for name, tensor, transposed in pairs:
        value = tensor.detach().numpy()
        expected = value.T if transposed else value
        np.testing.assert_allclose(ours.weights[name], expected, rtol=1e-7, atol=1e-9, err_msg=name)
    theirs.eval()
    np.testing.assert_allclose(
        ours.output(x), theirs(torch.from_numpy(x)).detach().numpy(), rtol=1e-7, atol=1e-9
    )


@pytest.mark.parametrize("activation", ACTIVATIONS)
def test_activations(activation):
    compare(activation, "cross_entropy", *OPTIMIZER_PAIRS[0])


@pytest.mark.parametrize("loss", LOSSES)
def test_losses(loss):
    compare("tanh", loss, *OPTIMIZER_PAIRS[0])


@pytest.mark.parametrize("pair", OPTIMIZER_PAIRS, ids=lambda pair: pair[0].type)
def test_optimizers(pair):
    compare("tanh", "cross_entropy", *pair)
