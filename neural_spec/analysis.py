"""Sizes, parameter counts and problems of a network."""

from typing import Literal

from pydantic import BaseModel

from neural_spec.architecture import Architecture, BatchNorm, Dense, Input, Node, Output, Task

ACTIVATIONS = {"relu", "leaky_relu", "sigmoid", "tanh", "gelu", "softmax"}
MANY_PARAMETERS = 10_000_000
MAX_PARAMETERS = 100_000_000


class DataShape(BaseModel):
    """What the chosen data needs from the network."""

    features: int
    # Number of classes, or None for regression.
    classes: int | None


class Issue(BaseModel):
    """An error means that the network cannot be trained, a warning does not."""

    severity: Literal["error", "warning"]
    node_id: str | None = None
    message: str


class NodeSummary(BaseModel):
    """Sizes are None while the block is not connected to the input."""

    input_size: int | None = None
    output_size: int | None = None
    weights: int = 0
    biases: int = 0
    parameters: int = 0


class Analysis(BaseModel):
    nodes: dict[str, NodeSummary]
    parameters: int
    issues: list[Issue]


def _summarise(node: Node, size: int | None) -> NodeSummary:
    if isinstance(node, Input):
        return NodeSummary(output_size=node.features)
    if size is None:
        return NodeSummary()
    output_size, weights, biases = size, 0, 0
    if isinstance(node, Dense | Output):
        output_size, weights, biases = node.units, size * node.units, node.units
    elif isinstance(node, BatchNorm):
        weights = biases = size  # Trainable scale and shift of every value.
    return NodeSummary(
        input_size=size,
        output_size=output_size,
        weights=weights,
        biases=biases,
        parameters=weights + biases,
    )


def _topological_order(ids: list[str], following: dict[str, list[str]]) -> list[str]:
    """Blocks in the order of computation. Blocks on or after a cycle are left out."""
    waiting = dict.fromkeys(ids, 0)
    for targets in following.values():
        for target in targets:
            waiting[target] += 1
    order = [node_id for node_id in ids if waiting[node_id] == 0]
    for node_id in order:
        for target in following[node_id]:
            waiting[target] -= 1
            if waiting[target] == 0:
                order.append(target)
    return order


def analyse(architecture: Architecture, task: Task, data: DataShape | None = None) -> Analysis:
    nodes = {node.id: node for node in architecture.nodes}
    following: dict[str, list[str]] = {node_id: [] for node_id in nodes}
    preceding: dict[str, list[str]] = {node_id: [] for node_id in nodes}
    for edge in architecture.edges:
        following[edge.source].append(edge.target)
        preceding[edge.target].append(edge.source)
    order = _topological_order(list(nodes), following)

    summaries = {node_id: NodeSummary() for node_id in nodes}
    for node_id in order:
        sources = preceding[node_id]
        size = summaries[sources[0]].output_size if sources else None
        summaries[node_id] = _summarise(nodes[node_id], size)
    parameters = sum(summary.parameters for summary in summaries.values())

    issues: list[Issue] = []

    def error(message: str, node_id: str | None = None) -> None:
        issues.append(Issue(severity="error", node_id=node_id, message=message))

    def warn(message: str, node_id: str | None = None) -> None:
        issues.append(Issue(severity="warning", node_id=node_id, message=message))

    # --- Structure
    for kind, title in ((Input, "Вход"), (Output, "Выход")):
        found = [node for node in nodes.values() if isinstance(node, kind)]
        if not found:
            error(f"Добавьте блок «{title}».")
        for extra in found[1:]:
            error(f"Блок «{title}» должен быть один.", extra.id)

    cyclic = set(nodes) - set(order)
    if cyclic:
        error("Соединения образуют круг. Данные должны идти от входа к выходу.")
    for node_id, node in nodes.items():
        if len(preceding[node_id]) > 1 or len(following[node_id]) > 1:
            error("Ветвление пока не поддерживается: у блока один вход и один выход.", node_id)
        if isinstance(node, Input):
            if preceding[node_id]:
                error("Перед входом не может быть других блоков.", node_id)
        elif not preceding[node_id]:  # Blocks further down are not reported separately.
            error("Данные не доходят до блока. Соедините его с предыдущим.", node_id)
        if isinstance(node, Output):
            if following[node_id]:
                error("После выхода не может быть других блоков.", node_id)
        elif not following[node_id]:
            error("Блок никуда не ведёт. Соедините его со следующим.", node_id)

    if parameters > MAX_PARAMETERS:
        error("В сети больше 100 миллионов параметров. Уменьшите слои.")
    elif parameters > MANY_PARAMETERS:
        warn("Параметров больше 10 миллионов: обучение будет долгим.")

    # --- Match with the task and the data
    for node in nodes.values():
        if isinstance(node, Input) and data and node.features != data.features:
            error(f"В данных признаков: {data.features}, а вход ждёт {node.features}.", node.id)
        if isinstance(node, Output):
            if task == "regression":
                if node.units != 1:
                    error("Для регрессии нужен один выход.", node.id)
            elif data and data.classes:
                # Two classes can also be told apart by a single logit.
                fits = node.units == data.classes or (data.classes == 2 and node.units == 1)
                if not fits:
                    error(f"В данных классов: {data.classes}, а выходов {node.units}.", node.id)

    # --- Advice
    for node_id, node in nodes.items():
        previous = nodes[preceding[node_id][0]] if preceding[node_id] else None
        if node.type == "softmax":
            warn("Softmax внутри сети замедляет обучение. На выходе он применится сам.", node_id)
        elif node.type == "flatten":
            warn("Табличные данные уже плоские, блок ничего не изменит.", node_id)
        if previous is None:
            continue
        if isinstance(node, Dense | Output) and isinstance(previous, Dense):
            warn("Два полносвязных слоя подряд работают как один. Добавьте активацию.", node_id)
        elif isinstance(node, Output) and isinstance(previous, Input):
            warn("Без скрытых слоёв сеть найдёт только линейную зависимость.", node_id)
        elif node.type in ACTIVATIONS and previous.type in ACTIVATIONS:
            warn("Две активации подряд обычно не нужны.", node_id)

    return Analysis(nodes=summaries, parameters=parameters, issues=issues)


def layer_chain(
    architecture: Architecture, task: Task, data: DataShape | None = None
) -> list[Node]:
    """Blocks from the input to the output. Raises ValueError if the network has errors."""
    messages = [
        issue.message for issue in analyse(architecture, task).issues if issue.severity == "error"
    ]
    if messages:
        raise ValueError(" ".join(messages))
    nodes = {node.id: node for node in architecture.nodes}
    following = {edge.source: edge.target for edge in architecture.edges}
    chain: list[Node] = [next(node for node in architecture.nodes if isinstance(node, Input))]
    while chain[-1].id in following:
        chain.append(nodes[following[chain[-1].id]])
    return chain
