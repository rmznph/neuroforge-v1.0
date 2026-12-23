"""ONNX graph of a network. It is built directly, so PyTorch is not needed."""

import json

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

from neural_spec import Architecture, Task, layer_chain

# The first version with the Gelu operation.
OPSET = 20
SIMPLE = {"relu": "Relu", "sigmoid": "Sigmoid", "tanh": "Tanh", "softmax": "Softmax"}


def to_onnx(
    architecture: Architecture,
    task: Task,
    weights: dict[str, np.ndarray],
    feature_names: list[str],
    classes: list[str] | None,
) -> bytes:
    """The input is a table of prepared features.

    The output is a table of class probabilities or a column of predicted values.
    """
    nodes, constants = [], []
    current = "features"

    def add(operation: str, inputs: list[str], output: str, **attributes) -> str:
        nodes.append(helper.make_node(operation, inputs, [output], name=output, **attributes))
        return output

    def constant(name: str, value: np.ndarray) -> str:
        constants.append(numpy_helper.from_array(value.astype(np.float32), name))
        return name

    chain = layer_chain(architecture, task)
    for node in chain[1:]:
        names = [f"{node.id}.weight", f"{node.id}.bias"]
        match node.type:
            case "dense" | "output":
                inputs = [constant(name, weights[name]) for name in names]
                current = add("Gemm", [current, *inputs], node.id)
            case "batch_norm":
                names += [f"{node.id}.running_mean", f"{node.id}.running_variance"]
                inputs = [constant(name, weights[name]) for name in names]
                current = add(
                    "BatchNormalization", [current, *inputs], node.id, epsilon=node.epsilon
                )
            case "leaky_relu":
                current = add("LeakyRelu", [current], node.id, alpha=node.slope)
            case "gelu":
                current = add("Gelu", [current], node.id, approximate="tanh")
            case "dropout" | "flatten":
                pass  # They change nothing in predictions for tables.
            case _:
                current = add(SIMPLE[node.type], [current], node.id)

    width = chain[-1].units
    result = "value"
    if task == "classification":
        result = "probabilities"
        if width == 1:
            # The only output is the logit of the second class.
            width = 2
            negative = add("Neg", [current], "negative")
            both = add("Concat", [negative, current], "both", axis=1)
            add("Sigmoid", [both], result)
        else:
            add("Softmax", [current], result, axis=1)
    else:
        add("Identity", [current], result)

    graph = helper.make_graph(
        nodes,
        "neuroforge",
        [helper.make_tensor_value_info("features", TensorProto.FLOAT, ["rows", chain[0].features])],
        [helper.make_tensor_value_info(result, TensorProto.FLOAT, ["rows", width])],
        constants,
    )
    model = helper.make_model(
        graph, producer_name="NEUROFORGE", opset_imports=[helper.make_opsetid("", OPSET)]
    )
    # Runtimes accept only versions they know, and nothing newer is used here.
    model.ir_version = 9
    metadata = {"features": json.dumps(feature_names, ensure_ascii=False)}
    if classes:
        metadata["classes"] = json.dumps(classes, ensure_ascii=False)
    helper.set_model_props(model, metadata)
    onnx.checker.check_model(model, full_check=True)
    return model.SerializeToString()
