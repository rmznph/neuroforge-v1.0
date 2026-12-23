"""PyTorch layers for the blocks of an architecture."""

import torch
from torch import Tensor, nn

from neural_spec import Node


class Dropout(nn.Module):
    """Dropout with its own random numbers, so that its state can be saved in a checkpoint."""

    def __init__(self, rate: float, generator: torch.Generator):
        super().__init__()
        self._keep = 1 - rate
        self._generator = generator

    def forward(self, x: Tensor) -> Tensor:
        if not self.training or self._keep == 1:
            return x
        mask = torch.empty_like(x).bernoulli_(self._keep, generator=self._generator)
        return x * mask / self._keep


def build_layer(node: Node, size: int, generator: torch.Generator) -> nn.Module:
    match node.type:
        case "dense" | "output":
            return nn.Linear(size, node.units)
        case "dropout":
            return Dropout(node.rate, generator)
        case "batch_norm":
            return nn.BatchNorm1d(size, eps=node.epsilon, momentum=node.momentum)
        case "flatten":
            return nn.Flatten()
        case "relu":
            return nn.ReLU()
        case "leaky_relu":
            return nn.LeakyReLU(node.slope)
        case "sigmoid":
            return nn.Sigmoid()
        case "tanh":
            return nn.Tanh()
        case "gelu":
            # The variant that NumPy Core computes.
            return nn.GELU(approximate="tanh")
        case "softmax":
            return nn.Softmax(dim=1)
    raise ValueError(f"Unknown block type: {node.type}")
