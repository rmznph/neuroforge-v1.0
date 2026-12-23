from neural_core.tensor import Array


class Layer:
    """One step of the network.

    `forward` remembers what `backward` needs. `backward` receives the gradient of the loss
    with respect to the output of the layer, stores the gradients of its own parameters
    and returns the gradient with respect to its input: this is the chain rule.
    """

    def __init__(self) -> None:
        # Values that the optimizer changes, and the gradients for them.
        self.parameters: dict[str, Array] = {}
        self.gradients: dict[str, Array] = {}
        # Values that the layer updates by itself.
        self.buffers: dict[str, Array] = {}

    def forward(self, x: Array, training: bool) -> Array:
        raise NotImplementedError

    def backward(self, gradient: Array) -> Array:
        raise NotImplementedError
