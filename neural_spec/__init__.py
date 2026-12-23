"""Network architecture format and its checks, shared by the backend and both engines."""

from neural_spec.analysis import Analysis, DataShape, analyse
from neural_spec.architecture import Architecture, Edge, Node, Position, Task

__version__ = "0.1.0"
__all__ = ["Analysis", "Architecture", "DataShape", "Edge", "Node", "Position", "Task", "analyse"]
