"""Choosing between the processor and an NVIDIA graphics card."""

import platform
from typing import Literal

import torch
from pydantic import BaseModel

Device = Literal["auto", "cpu", "cuda"]


class DeviceInfo(BaseModel):
    type: Literal["cpu", "cuda"]
    name: str
    # Total memory of the graphics card.
    memory_bytes: int | None
    torch_version: str


def resolve_device(choice: Device = "auto") -> torch.device:
    """Without a suitable graphics card the processor is used, whatever the choice."""
    use_cuda = choice != "cpu" and torch.cuda.is_available()
    return torch.device("cuda" if use_cuda else "cpu")


def describe_device(device: torch.device) -> DeviceInfo:
    if device.type == "cuda":
        properties = torch.cuda.get_device_properties(device)
        name, memory = properties.name, properties.total_memory
    else:
        name, memory = platform.processor() or platform.machine(), None
    return DeviceInfo(
        type=device.type, name=name, memory_bytes=memory, torch_version=torch.__version__
    )
