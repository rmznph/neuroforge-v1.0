import numpy as np

from neural_spec import Architecture, initial_weights


def test_initial_weights():
    blocks = [
        {"type": "input", "features": 100},
        {"type": "dense", "units": 200},
        {"type": "batch_norm"},
        {"type": "relu"},
        {"type": "dense", "units": 200},
        {"type": "tanh"},
        {"type": "output", "units": 3},
    ]
    architecture = Architecture.model_validate(
        {
            "nodes": [{"id": f"n{i}", **block} for i, block in enumerate(blocks)],
            "edges": [{"source": f"n{i}", "target": f"n{i + 1}"} for i in range(6)],
        }
    )
    weights = initial_weights(architecture, "classification", seed=1)
    shapes = {name: value.shape for name, value in weights.items()}
    assert shapes == {
        "n1.weight": (100, 200),
        "n1.bias": (200,),
        "n2.weight": (200,),
        "n2.bias": (200,),
        "n2.running_mean": (200,),
        "n2.running_variance": (200,),
        "n4.weight": (200, 200),
        "n4.bias": (200,),
        "n6.weight": (200, 3),
        "n6.bias": (3,),
    }
    # The variance is 2 / (inputs + units), and twice as large before a rectifier.
    np.testing.assert_allclose(weights["n1.weight"].var(), 4 / 300, rtol=0.05)
    np.testing.assert_allclose(weights["n4.weight"].var(), 2 / 400, rtol=0.05)
    again = initial_weights(architecture, "classification", seed=1)
    other = initial_weights(architecture, "classification", seed=2)
    assert np.array_equal(weights["n1.weight"], again["n1.weight"])
    assert not np.array_equal(weights["n1.weight"], other["n1.weight"])
