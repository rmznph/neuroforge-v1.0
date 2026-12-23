"""Training and the choice of a device."""

from pytorch_engine.training.device import DeviceInfo, describe_device, resolve_device
from pytorch_engine.training.trainer import Trainer

__all__ = ["DeviceInfo", "Trainer", "describe_device", "resolve_device"]
