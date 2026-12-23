"""Weights in the format of PyTorch, for use outside of NEUROFORGE."""

from typing import BinaryIO

import torch

from neural_spec import Architecture, Task
from neural_spec.weights import Weights
from pytorch_engine.models import Network


def save_state_dict(
    architecture: Architecture, task: Task, weights: Weights, file: BinaryIO
) -> None:
    """Save the state of an `nn.Sequential` that has one module for every block after the input."""
    network = Network(architecture, task)
    network.load_weights(weights)
    torch.save(network.module.state_dict(), file)
