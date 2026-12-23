"""Networks and training."""

from neural_core.engine.network import Network
from neural_core.engine.trainer import Trainer
from neural_spec import Table, TrainingDivergedError

__all__ = ["Network", "Table", "Trainer", "TrainingDivergedError"]
