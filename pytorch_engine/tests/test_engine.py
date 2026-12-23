import io

import numpy as np
import pytest
import torch

from neural_core import Trainer as CoreTrainer
from neural_spec import Architecture, Table, TrainingConfig, TrainingDivergedError
from pytorch_engine import Network, Trainer, describe_device, resolve_device

DEVICES = ["cpu"] + ["cuda"] * torch.cuda.is_available()


def network_spec(*blocks, features=2, units=2):
    """Connect blocks one after another. Their ids are "n0", "n1" and so on."""
    blocks = [{"type": "input", "features": features}, *blocks, {"type": "output", "units": units}]
    nodes = [{"id": f"n{i}", **block} for i, block in enumerate(blocks)]
    edges = [{"source": f"n{i}", "target": f"n{i + 1}"} for i in range(len(blocks) - 1)]
    return Architecture.model_validate({"nodes": nodes, "edges": edges})


DENSE = {"type": "dense", "units": 16}
NORM = {"type": "batch_norm"}
DROPOUT = {"type": "dropout", "rate": 0.2}


def rings(count, seed=0):
    """Two classes: points inside a circle and around it."""
    rng = np.random.default_rng(seed)
    y = np.arange(count) % 2
    angle, radius = rng.uniform(0, 2 * np.pi, count), 0.5 + y + rng.normal(0, 0.1, count)
    return Table(np.column_stack([np.cos(angle), np.sin(angle)]) * radius[:, None], y)


def without_time(results):
    return [result.model_dump(exclude={"seconds", "memory_bytes"}) for result in results]


ACTIVATIONS = ["relu", "leaky_relu", "gelu", "tanh", "sigmoid", "softmax"]
OPTIMIZERS = [
    {"type": "sgd", "learning_rate": 0.1, "weight_decay": 0.001},
    {"type": "momentum", "learning_rate": 0.05},
    {"type": "adam", "learning_rate": 0.01},
]
CASES = [
    *[(activation, "cross_entropy", OPTIMIZERS[2]) for activation in ACTIVATIONS],
    *[("tanh", "cross_entropy", optimizer) for optimizer in OPTIMIZERS[:2]],
    *[("tanh", loss, OPTIMIZERS[0]) for loss in ("bce_with_logits", "mse", "mae")],
]


@pytest.mark.parametrize(("activation", "loss", "optimizer"), CASES)
def test_whole_training_matches_numpy_core(activation, loss, optimizer):
    """The same settings give the same training: weights, batches, early stopping and all."""
    task = "classification" if loss in {"cross_entropy", "bce_with_logits"} else "regression"
    units = 2 if loss == "cross_entropy" else 1
    spec = network_spec(DENSE, NORM, {"type": activation}, DENSE, {"type": "tanh"}, units=units)
    config = TrainingConfig(epochs=15, optimizer=optimizer, loss=loss, early_stopping=5)
    data = (spec, task, config, rings(129), rings(60, seed=1))
    core = CoreTrainer(*data)
    engine = Trainer(*data, device="cpu", dtype=torch.float64)

    expected, results = list(core.run()), list(engine.run())
    assert len(results) == len(expected)
    for ours, theirs in zip(without_time(results), without_time(expected), strict=True):
        assert ours.pop("gradient_norms") == pytest.approx(
            theirs.pop("gradient_norms"), rel=1e-6, abs=1e-9
        )
        for name, value in theirs.items():
            # Regression has no accuracy.
            assert ours[name] == (value and pytest.approx(value, rel=1e-6)), name

    x = rings(20, seed=2).x
    np.testing.assert_allclose(engine.network.output(x), core.network.output(x), atol=1e-6)
    if task == "classification":
        np.testing.assert_allclose(
            engine.network.probabilities(x), core.network.probabilities(x), atol=1e-6
        )


def test_weights_move_between_engines():
    spec = network_spec(DENSE, NORM, {"type": "relu"}, DROPOUT)
    core = CoreTrainer(spec, "classification", TrainingConfig(epochs=3), rings(100))
    list(core.run())
    network = Network(spec, "classification")
    network.load_weights(core.network.weights)
    x = rings(50, seed=1).x
    np.testing.assert_allclose(network.output(x), core.network.output(x), rtol=1e-4, atol=1e-5)
    core.network.load_weights(network.weights)


@pytest.mark.parametrize("device", DEVICES)
@pytest.mark.parametrize("optimizer", OPTIMIZERS, ids=lambda value: value["type"])
def test_learns(device, optimizer):
    spec = network_spec(DENSE, NORM, {"type": "relu"}, DROPOUT, DENSE, {"type": "relu"})
    validation = rings(200, seed=1)
    trainer = Trainer(
        spec,
        "classification",
        TrainingConfig(epochs=40, optimizer=optimizer),
        rings(400),
        validation,
        device=device,
    )
    results = list(trainer.run())
    assert results[-1].validation_accuracy > 0.97
    accuracy = np.mean(trainer.network.predict(validation.x) == validation.y)
    assert accuracy == results[-1].validation_accuracy
    assert (results[-1].memory_bytes is not None) == (device == "cuda")


@pytest.mark.parametrize("device", DEVICES)
@pytest.mark.parametrize("optimizer", ["sgd", "momentum", "adam"])
def test_pause_changes_nothing(device, optimizer):
    spec = network_spec(DENSE, NORM, {"type": "relu"}, DROPOUT)
    config = TrainingConfig(epochs=10, optimizer={"type": optimizer}, early_stopping=9)

    def create():
        data = (rings(101), rings(50, seed=1))
        return Trainer(spec, "classification", config, *data, device=device)

    whole = create()
    expected = list(whole.run())
    first, file = create(), io.BytesIO()
    results = [first.run_epoch() for _ in range(4)]
    first.save_checkpoint(file)
    file.seek(0)
    second = create()
    second.load_checkpoint(file)
    results += second.run()

    assert without_time(results) == without_time(expected)
    for name, value in whole.network.weights.items():
        assert np.array_equal(value, second.network.weights[name]), name


def test_checkpoint_of_another_engine_is_refused():
    data = (network_spec(DENSE), "classification", TrainingConfig(), rings(20))
    file = io.BytesIO()
    CoreTrainer(*data).save_checkpoint(file)
    file.seek(0)
    with pytest.raises(ValueError, match="numpy"):
        Trainer(*data).load_checkpoint(file)


def test_divergence_is_reported():
    x = rings(100).x * 1e4
    config = TrainingConfig(optimizer={"type": "sgd", "learning_rate": 10})
    trainer = Trainer(network_spec(DENSE, units=1), "regression", config, Table(x, x[:, 0]))
    with pytest.raises(TrainingDivergedError):
        list(trainer.run())


def test_global_random_numbers_do_not_matter():
    data = (network_spec(DENSE, DROPOUT), "classification", TrainingConfig(epochs=2), rings(50))
    torch.manual_seed(1)
    first = list(Trainer(*data).run())
    torch.manual_seed(2)
    assert without_time(Trainer(*data).run()) == without_time(first)


@pytest.mark.parametrize("has_card", [True, False])
def test_choice_of_device(monkeypatch, has_card):
    monkeypatch.setattr(torch.cuda, "is_available", lambda: has_card)
    best = "cuda" if has_card else "cpu"
    chosen = [resolve_device(choice).type for choice in ("auto", "cuda", "cpu")]
    assert chosen == [best, best, "cpu"]


def test_device_description():
    info = describe_device(torch.device("cpu"))
    assert info.type == "cpu"
    assert info.name
    assert info.torch_version == torch.__version__


@pytest.mark.parametrize("device", DEVICES)
def test_snapshots_match_numpy_core(device):
    spec = network_spec(DENSE, NORM, {"type": "relu"}, DROPOUT)
    data = (spec, "classification", TrainingConfig(epochs=1), rings(64))
    core, trainer = CoreTrainer(*data), Trainer(*data, device=device)
    # The dropout of the engines differs, so only the starting weights are the same.
    for own, other in zip(core.snapshot().layers, trainer.snapshot().layers, strict=True):
        assert (own.id, own.neurons) == (other.id, other.neurons)
        np.testing.assert_allclose(own.values, other.values, rtol=2e-3, atol=1e-5)
        if own.weights:
            np.testing.assert_allclose(own.weights, other.weights, rtol=2e-3)
