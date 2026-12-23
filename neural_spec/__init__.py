"""Formats shared by the backend and both engines: networks, training settings and results."""

from neural_spec.analysis import Analysis, DataShape, analyse, layer_chain
from neural_spec.architecture import Architecture, Edge, Node, Position, Task
from neural_spec.training import EpochResult, Loss, TrainingConfig, resolve_loss

__version__ = "0.1.0"
__all__ = [
    "Analysis",
    "Architecture",
    "DataShape",
    "Edge",
    "EpochResult",
    "Loss",
    "Node",
    "Position",
    "Task",
    "TrainingConfig",
    "analyse",
    "layer_chain",
    "resolve_loss",
]
