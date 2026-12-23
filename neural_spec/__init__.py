"""What the backend and both engines share: formats, checks and the training loop."""

from neural_spec.analysis import Analysis, DataShape, analyse, layer_chain
from neural_spec.architecture import Architecture, Edge, Node, Position, Task
from neural_spec.snapshot import LayerSnapshot, Snapshot, take_snapshot
from neural_spec.trainer import BaseTrainer, Table, Totals, TrainingDivergedError
from neural_spec.training import EpochResult, Loss, TrainingConfig, resolve_loss
from neural_spec.weights import check_weights, initial_weights

__version__ = "0.1.0"
__all__ = [
    "Analysis",
    "Architecture",
    "BaseTrainer",
    "DataShape",
    "Edge",
    "EpochResult",
    "LayerSnapshot",
    "Loss",
    "Node",
    "Position",
    "Snapshot",
    "Table",
    "Task",
    "Totals",
    "TrainingConfig",
    "TrainingDivergedError",
    "analyse",
    "check_weights",
    "initial_weights",
    "layer_chain",
    "resolve_loss",
    "take_snapshot",
]
