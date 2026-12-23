"""A PyTorch network built from its architecture."""

import numpy as np
import torch
from torch import Tensor, nn

from neural_spec import Architecture, Task, check_weights, initial_weights, layer_chain
from neural_spec.trainer import to_prediction
from neural_spec.weights import Weights
from pytorch_engine.layers import build_layer

EVALUATION_ROWS = 4096


class Network:
    """The weights have the same names and shapes as in NumPy Core, so they are interchangeable."""

    def __init__(
        self,
        architecture: Architecture,
        task: Task,
        seed: int = 0,
        device: torch.device | str = "cpu",
        dtype: torch.dtype = torch.float32,
    ):
        """Raises ValueError if the architecture has errors."""
        self.task = task
        self.device = torch.device(device)
        self.dtype = dtype
        self.dropout_rng = torch.Generator(self.device).manual_seed(seed)
        chain = layer_chain(architecture, task)
        size = chain[0].features
        layers = []
        for node in chain[1:]:
            layers.append(build_layer(node, size, self.dropout_rng))
            size = getattr(node, "units", size)
        self.module = nn.Sequential(*layers).to(self.device, dtype)
        self._layers = {node.id: layer for node, layer in zip(chain[1:], layers, strict=True)}
        self.load_weights(initial_weights(architecture, task, seed))

    @property
    def parameters(self) -> dict[str, nn.Parameter]:
        """Trainable tensors in the layout of PyTorch."""
        return {
            f"{node_id}.{name}": value
            for node_id, layer in self._layers.items()
            for name, value in layer.named_parameters()
        }

    @property
    def views(self) -> dict[str, Tensor]:
        """Views of all weights in the common layout."""
        tensors = {}
        for node_id, layer in self._layers.items():
            if isinstance(layer, nn.Linear):
                # PyTorch keeps the weights of a dense layer as (units, inputs).
                tensors[f"{node_id}.weight"] = layer.weight.detach().T
                tensors[f"{node_id}.bias"] = layer.bias.detach()
            elif isinstance(layer, nn.BatchNorm1d):
                tensors[f"{node_id}.weight"] = layer.weight.detach()
                tensors[f"{node_id}.bias"] = layer.bias.detach()
                tensors[f"{node_id}.running_mean"] = layer.running_mean
                tensors[f"{node_id}.running_variance"] = layer.running_var
        return tensors

    @property
    def weights(self) -> Weights:
        """Copies of everything that must be saved to restore the network."""
        return {name: tensor.cpu().numpy().copy(order="C") for name, tensor in self.views.items()}

    def load_weights(self, weights: Weights) -> None:
        check_weights(self.weights, weights)
        for name, tensor in self.views.items():
            tensor.copy_(torch.from_numpy(weights[name]))

    def evaluate(self, x: Tensor) -> Tensor:
        """The raw output for a tensor on the device. Large tables are processed in parts."""
        self.module.eval()
        with torch.inference_mode():
            return torch.cat([self.module(part) for part in x.split(EVALUATION_ROWS)])

    def trace(self, row: np.ndarray) -> dict[str, np.ndarray]:
        """What every block gives for one row, by the ids of the blocks."""
        self.module.eval()
        x = torch.as_tensor(row, dtype=self.dtype, device=self.device)[None]
        outputs = {}
        with torch.inference_mode():
            for node_id, layer in self._layers.items():
                x = layer(x)
                outputs[node_id] = x[0].cpu().numpy()
        return outputs

    def _output(self, x: np.ndarray) -> Tensor:
        return self.evaluate(torch.as_tensor(x, dtype=self.dtype, device=self.device))

    def output(self, x: np.ndarray) -> np.ndarray:
        """The raw output: logits or predicted values."""
        return self._output(x).cpu().numpy()

    def predict(self, x: np.ndarray) -> np.ndarray:
        """Class numbers for classification, values for regression."""
        return to_prediction(self.output(x), self.task)

    def probabilities(self, x: np.ndarray) -> np.ndarray:
        """The probability of every class. Rows add up to 1."""
        if self.task != "classification":
            raise ValueError("Only classification has probabilities")
        logits = self._output(x)
        if logits.shape[1] == 1:
            return torch.cat([(-logits).sigmoid(), logits.sigmoid()], dim=1).cpu().numpy()
        return logits.softmax(dim=1).cpu().numpy()
