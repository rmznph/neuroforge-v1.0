import numpy as np

from neural_spec import Architecture


def network_spec(*blocks) -> Architecture:
    """Connect blocks one after another. Their ids are "n0", "n1" and so on."""
    nodes = [{"id": f"n{i}", **block} for i, block in enumerate(blocks)]
    edges = [{"source": f"n{i}", "target": f"n{i + 1}"} for i in range(len(blocks) - 1)]
    return Architecture.model_validate({"nodes": nodes, "edges": edges})


def mlp(features: int, hidden: list[int], outputs: int, activation: str = "relu") -> Architecture:
    blocks = [{"type": "input", "features": features}]
    for units in hidden:
        blocks += [{"type": "dense", "units": units}, {"type": activation}]
    return network_spec(*blocks, {"type": "output", "units": outputs})


def moons(count: int, seed: int = 0):
    """Two interleaved half circles, which a straight line cannot separate."""
    rng = np.random.default_rng(seed)
    y = np.arange(count) % 2
    angle = rng.uniform(0, np.pi, count)
    x = np.column_stack([np.cos(angle), np.sin(angle)])
    x[y == 1] = [1, 0.5] - x[y == 1]
    return x + rng.normal(0, 0.1, x.shape), y
