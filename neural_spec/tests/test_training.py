import pytest
from pydantic import ValidationError

from neural_spec import Architecture, TrainingConfig, layer_chain, resolve_loss


def network(units):
    return Architecture.model_validate(
        {
            "nodes": [
                {"id": "out", "type": "output", "units": units},
                {"id": "in", "type": "input", "features": 2},
                {"id": "act", "type": "relu"},
            ],
            "edges": [{"source": "act", "target": "out"}, {"source": "in", "target": "act"}],
        }
    )


def test_layer_chain_follows_connections():
    assert [node.id for node in layer_chain(network(3), "classification")] == ["in", "act", "out"]


def test_layer_chain_refuses_networks_with_errors():
    with pytest.raises(ValueError, match="один выход"):
        layer_chain(network(3), "regression")


@pytest.mark.parametrize(
    ("units", "task", "chosen", "expected"),
    [
        (3, "classification", None, "cross_entropy"),
        (1, "classification", None, "bce_with_logits"),
        (1, "regression", None, "mse"),
        (1, "regression", "mae", "mae"),
    ],
)
def test_loss_fits_the_network(units, task, chosen, expected):
    assert resolve_loss(network(units), task, chosen) == expected


def test_wrong_loss_is_refused():
    with pytest.raises(ValueError, match="cross_entropy"):
        resolve_loss(network(3), "classification", "mse")


def test_training_settings():
    config = TrainingConfig.model_validate({"optimizer": {"type": "momentum"}})
    assert (config.optimizer.learning_rate, config.optimizer.momentum) == (0.01, 0.9)
    for wrong in [{"epochs": 0}, {"optimizer": {"type": "sgd", "beta1": 0.9}}, {"speed": 1}]:
        with pytest.raises(ValidationError):
            TrainingConfig.model_validate(wrong)
