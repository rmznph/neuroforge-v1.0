"""The network in PyTorch."""

import torch
from torch import nn


def _layer(node, size):
    kind = node["type"]
    if kind in {"dense", "output"}:
        return nn.Linear(size, node["units"])
    if kind == "batch_norm":
        return nn.BatchNorm1d(size, eps=node["epsilon"], momentum=node["momentum"])
    if kind == "dropout":
        return nn.Dropout(node["rate"])
    if kind == "leaky_relu":
        return nn.LeakyReLU(node["slope"])
    return {
        "relu": nn.ReLU,
        "sigmoid": nn.Sigmoid,
        "tanh": nn.Tanh,
        "gelu": lambda: nn.GELU(approximate="tanh"),
        "softmax": lambda: nn.Softmax(dim=1),
        "flatten": nn.Flatten,
    }[kind]()


def build(architecture):
    """An nn.Sequential with one module for every block after the input."""
    nodes = {node["id"]: node for node in architecture["nodes"]}
    following = {edge["source"]: edge["target"] for edge in architecture["edges"]}
    current = next(node for node in nodes.values() if node["type"] == "input")
    size = current["features"]
    layers = []
    while current["id"] in following:
        current = nodes[following[current["id"]]]
        layers.append(_layer(current, size))
        size = current.get("units", size)
    return nn.Sequential(*layers)


class Network:
    def __init__(self, architecture, folder):
        self.module = build(architecture)
        # weights_only forbids running code from the file.
        state = torch.load(folder / "weights.pth", map_location="cpu", weights_only=True)
        self.module.load_state_dict(state)
        self.module.eval()

    def __call__(self, x):
        with torch.inference_mode():
            return self.module(torch.from_numpy(x)).numpy()
