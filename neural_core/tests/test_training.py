import io

import numpy as np
import pytest
from helpers import mlp, moons, network_spec

from neural_core import Network, Table, Trainer, TrainingDivergedError
from neural_spec import TrainingConfig

ADAM = {"type": "adam", "learning_rate": 0.01}


def train(spec, task, data, validation=None, **settings):
    settings = {"optimizer": ADAM, **settings}
    trainer = Trainer(spec, task, TrainingConfig(**settings), data, validation)
    return trainer, list(trainer.run())


@pytest.mark.parametrize("activation", ["relu", "leaky_relu", "gelu", "tanh", "sigmoid"])
def test_overfits_random_labels(activation):
    """Ten random points with random classes can only be learned by heart."""
    rng = np.random.default_rng(0)
    data = Table(rng.normal(size=(10, 4)), rng.integers(0, 3, 10))
    spec = mlp(4, [32, 32], 3, activation)
    _, results = train(spec, "classification", data, epochs=400, batch_size=5)
    assert results[-1].train_accuracy == 1
    assert results[-1].train_loss < 0.01


@pytest.mark.parametrize(
    "optimizer",
    [
        {"type": "sgd", "learning_rate": 0.3},
        {"type": "momentum", "learning_rate": 0.05},
        {"type": "adam", "learning_rate": 0.01},
    ],
)
@pytest.mark.parametrize("outputs", [1, 2])
def test_converges_on_moons(optimizer, outputs):
    validation = Table(*moons(200, seed=1))
    trainer, results = train(
        mlp(2, [16, 16], outputs),
        "classification",
        Table(*moons(400)),
        validation,
        epochs=60,
        optimizer=optimizer,
    )
    assert results[-1].validation_accuracy > 0.97
    assert results[-1].train_loss < results[0].train_loss / 3
    predicted = trainer.network.predict(validation.x)
    assert np.mean(predicted == validation.y) == results[-1].validation_accuracy
    probabilities = trainer.network.probabilities(validation.x)
    assert probabilities.shape == (200, 2)
    np.testing.assert_allclose(probabilities.sum(axis=1), 1)
    assert np.array_equal(probabilities.argmax(axis=1), predicted)


@pytest.mark.parametrize("loss", ["mse", "mae"])
def test_regression_learns_a_curve(loss):
    x = np.random.default_rng(0).uniform(-3, 3, (500, 1))
    data = Table(x, np.sin(x[:, 0]))
    trainer, results = train(mlp(1, [32, 32], 1, "tanh"), "regression", data, epochs=80, loss=loss)
    assert results[-1].train_accuracy is None
    network = Network(mlp(1, [32, 32], 1, "tanh"), "regression")
    network.load_weights(trainer.trained_weights())
    assert np.abs(network.predict(data.x) - data.y).mean() < 0.1


@pytest.mark.parametrize("loss", ["mse", "mae"])
def test_regression_with_large_targets(loss):
    """Prices in millions are learned as easily as small numbers, and reported in full."""
    x = np.random.default_rng(0).uniform(-1, 1, (300, 2))
    data = Table(x, 5e6 + 1e6 * x[:, 0])
    spec = mlp(2, [16], 1)
    trainer, results = train(spec, "regression", data, data, epochs=100, loss=loss)
    network = Network(spec, "regression")
    network.load_weights(trainer.trained_weights())
    errors = network.predict(x) - data.y
    assert np.abs(errors).mean() < 1e5
    expected = np.mean(errors**2) if loss == "mse" else np.abs(errors).mean()
    assert results[-1].validation_loss == pytest.approx(expected)


def full_spec():
    return network_spec(
        {"type": "input", "features": 2},
        {"type": "dense", "units": 16},
        {"type": "batch_norm"},
        {"type": "relu"},
        {"type": "dropout", "rate": 0.2},
        {"type": "output", "units": 2},
    )


def without_time(results):
    return [result.model_dump(exclude={"seconds"}) for result in results]


@pytest.mark.parametrize("optimizer", ["sgd", "momentum", "adam"])
def test_pause_changes_nothing(optimizer):
    settings = TrainingConfig(epochs=12, optimizer={"type": optimizer}, early_stopping=10)
    data, validation = Table(*moons(101)), Table(*moons(50, seed=1))

    def create():
        return Trainer(full_spec(), "classification", settings, data, validation)

    whole = create()
    expected = list(whole.run())

    first, file = create(), io.BytesIO()
    results = [first.run_epoch() for _ in range(5)]
    first.save_checkpoint(file)
    file.seek(0)
    second = create()
    second.load_checkpoint(file)
    results += second.run()

    assert without_time(results) == without_time(expected)
    for name, value in whole.network.weights.items():
        assert np.array_equal(value, second.network.weights[name]), name


def test_seed_defines_the_result():
    data = Table(*moons(60))
    runs = [train(full_spec(), "classification", data, epochs=3, seed=s)[1] for s in (1, 1, 2)]
    assert without_time(runs[0]) == without_time(runs[1]) != without_time(runs[2])


def test_early_stopping_returns_the_best_weights():
    rng = np.random.default_rng(0)
    x, noise = moons(40)[0], rng.integers(0, 2, 40)
    validation = Table(*moons(40, seed=1))
    trainer, results = train(
        mlp(2, [64], 2),
        "classification",
        Table(x, noise),
        validation,
        epochs=500,
        early_stopping=15,
    )
    best = min(results, key=lambda result: result.validation_loss)
    assert len(results) == best.epoch + 15 < 500
    assert trainer._evaluate(validation).loss / 40 == pytest.approx(best.validation_loss)


def test_single_leftover_row_joins_the_last_batch():
    _, results = train(full_spec(), "classification", Table(*moons(33)), epochs=2, batch_size=32)
    assert len(results) == 2


def test_divergence_is_reported():
    x = np.random.default_rng(0).normal(size=(100, 1)) * 1000
    with pytest.raises(TrainingDivergedError, match="learning rate"):
        train(
            mlp(1, [8], 1),
            "regression",
            Table(x, x[:, 0]),
            optimizer={"type": "sgd", "learning_rate": 1},
        )


def test_gradients_are_reported_for_every_parameter():
    trainer, [result] = train(full_spec(), "classification", Table(*moons(40)), epochs=1)
    assert result.gradient_norms.keys() == trainer.network.parameters.keys()
    assert result.gradient_norms["n1.weight"] > 0
    assert result.gradient_norms["n5.weight"] > 0


@pytest.mark.parametrize(
    ("data", "settings", "message"),
    [
        (Table(np.ones((4, 3)), np.zeros(4)), {}, "2 features"),
        (Table(np.ones((4, 2)), np.zeros(3)), {}, "one target"),
        (Table(np.ones((0, 2)), np.zeros(0)), {}, "at least one row"),
        (Table(np.ones((4, 2)), np.array([0, 1, 2, 0])), {}, "classes"),
        (Table(np.full((4, 2), np.nan), np.zeros(4)), {}, "missing"),
        (Table(np.ones((4, 2)), np.zeros(4)), {"early_stopping": 5}, "validation"),
        (Table(np.ones((4, 2)), np.zeros(4)), {"loss": "mse"}, "cross_entropy"),
        (Table(np.ones((4, 2)), np.zeros(4)), {"batch_size": 1}, "two rows"),
    ],
)
def test_wrong_input_is_refused(data, settings, message):
    with pytest.raises(ValueError, match=message):
        train(full_spec(), "classification", data, **settings)


def test_weights_of_another_network_are_refused():
    small, large = (Network(mlp(2, [size], 2), "classification") for size in (4, 8))
    with pytest.raises(ValueError, match="shape"):
        small.load_weights(large.weights)
    with pytest.raises(ValueError, match="another network"):
        small.load_weights({})
