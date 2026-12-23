"""The JSON format of a network: blocks on a canvas and the connections between them.

An unfinished network is a valid document, so that drafts can be saved.
Whether it can be trained is decided by `neural_spec.analysis`.
"""

from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

Task = Literal["classification", "regression"]
Size = Annotated[int, Field(ge=1, le=10_000)]
NodeId = Annotated[str, Field(min_length=1, max_length=50, pattern=r"^[\w-]+$")]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Position(_Model):
    x: float = 0
    y: float = 0


class _Block(_Model):
    id: NodeId
    position: Position = Position()


class Input(_Block):
    type: Literal["input"]
    features: Size


class Dense(_Block):
    type: Literal["dense"]
    units: Size


class Dropout(_Block):
    type: Literal["dropout"]
    rate: float = Field(ge=0, lt=1)


class BatchNorm(_Block):
    type: Literal["batch_norm"]
    # Share of the new batch in the running statistics, as in PyTorch.
    momentum: float = Field(default=0.1, gt=0, le=1)
    epsilon: float = Field(default=1e-5, gt=0, le=0.1)


class LeakyReLU(_Block):
    type: Literal["leaky_relu"]
    slope: float = Field(default=0.01, ge=0, le=1)


class Simple(_Block):
    """Blocks without settings."""

    type: Literal["flatten", "relu", "sigmoid", "tanh", "gelu", "softmax"]


class Output(_Block):
    """The last fully connected layer. It returns logits or, for regression, the value itself."""

    type: Literal["output"]
    units: Size


Node = Annotated[
    Input | Dense | Dropout | BatchNorm | LeakyReLU | Simple | Output, Field(discriminator="type")
]


class Edge(_Model):
    source: NodeId
    target: NodeId


class Architecture(_Model):
    nodes: list[Node] = Field(max_length=200)
    edges: list[Edge] = Field(max_length=400)

    @model_validator(mode="after")
    def check_references(self) -> Self:
        ids = {node.id for node in self.nodes}
        if len(ids) != len(self.nodes):
            raise ValueError("Node ids must be unique")
        pairs = {(edge.source, edge.target) for edge in self.edges}
        if len(pairs) != len(self.edges):
            raise ValueError("Edges must be unique")
        if any(end not in ids for pair in pairs for end in pair):
            raise ValueError("Edges must connect existing nodes")
        return self
