import json

import numpy as np

from neural_spec import Architecture, initial_weights, layer_chain, take_snapshot
from neural_spec.snapshot import shown_neurons


def network():
    blocks = [
        {"type": "input", "features": 3},
        {"type": "dense", "units": 64},
        {"type": "relu"},
        {"type": "output", "units": 2},
    ]
    return Architecture.model_validate(
        {
            "nodes": [{"id": f"n{i}", **block} for i, block in enumerate(blocks)],
            "edges": [{"source": f"n{i}", "target": f"n{i + 1}"} for i in range(3)],
        }
    )


def test_large_layers_are_thinned_out_evenly():
    assert shown_neurons(3) == [0, 1, 2]
    assert shown_neurons(10) == list(range(10))
    assert shown_neurons(64) == [0, 7, 14, 21, 28, 35, 42, 49, 56, 63]
    assert len(set(shown_neurons(11))) == 10


def test_snapshot_shows_real_numbers():
    chain = layer_chain(network(), "classification")
    weights = initial_weights(network(), "classification", seed=1)
    trace = {
        "n0": np.array([1.0, -2.0, 0.5]),
        "n1": np.full(64, -1.0),
        # The signal after the activation is what the next layer gets.
        "n2": np.arange(64.0),
        "n3": np.array([np.inf, 0.123456]),
    }
    first, hidden, last = take_snapshot(chain, weights, trace).layers
    assert (first.id, first.weights, first.biases) == ("n0", None, None)
    assert hidden.values == [float(i) for i in shown_neurons(64)]
    assert last.values == [0, 0.1235]
    shown = weights["n3.weight"][shown_neurons(64)]
    np.testing.assert_allclose(last.weights, shown, rtol=1e-3)
    assert np.shape(hidden.weights) == (3, 10)
    assert hidden.biases == [0] * 10


def test_snapshot_without_a_signal_is_valid_json():
    chain = layer_chain(network(), "classification")
    weights = initial_weights(network(), "classification", seed=1)
    snapshot = take_snapshot(chain, weights)
    assert all(layer.values is None for layer in snapshot.layers)
    json.dumps(snapshot.model_dump(), allow_nan=False)
