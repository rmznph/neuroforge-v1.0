"""NEUROFORGE Engine: networks trained with PyTorch, on the processor or on a graphics card."""

from neural_spec import Table, TrainingDivergedError
from pytorch_engine.models import Network
from pytorch_engine.training import DeviceInfo, Trainer, describe_device, resolve_device

__version__ = "0.1.0"
__all__ = [
    "DeviceInfo",
    "Network",
    "Table",
    "Trainer",
    "TrainingDivergedError",
    "describe_device",
    "resolve_device",
]
