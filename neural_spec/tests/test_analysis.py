import pytest
from pydantic import ValidationError

from neural_spec import Architecture, DataShape, analyse


def chain(*blocks):
    """Connect blocks one after another. Their ids are their positions: "0", "1" and so on."""
    nodes = [{"id": str(i), **block} for i, block in enumerate(blocks)]
    edges = [{"source": str(i), "target": str(i + 1)} for i in range(len(blocks) - 1)]
    return {"nodes": nodes, "edges": edges}


def block(kind, **settings):
    return {"type": kind, **settings}


INPUT, OUTPUT = block("input", features=20), block("output", units=3)
DENSE, RELU = block("dense", units=128), block("relu")
GOOD = chain(INPUT, DENSE, RELU, OUTPUT)


def check(document, task="classification", data=None):
    return analyse(Architecture.model_validate(document), task, data)


def errors(analysis):
    return [(i.node_id, i.message) for i in analysis.issues if i.severity == "error"]


def warnings(analysis):
    return [i.node_id for i in analysis.issues if i.severity == "warning"]


def test_sizes_and_parameters():
    analysis = check(
        chain(
            block("input", features=128),
            block("dense", units=64),
            block("batch_norm"),
            block("relu"),
            block("dropout", rate=0.2),
            block("output", units=10),
        )
    )
    assert analysis.issues == []
    dense = analysis.nodes["1"]
    # The example from the specification: 128 x 64 + 64.
    assert (dense.weights, dense.biases, dense.parameters) == (8192, 64, 8256)
    assert analysis.nodes["2"].parameters == 128
    assert [analysis.nodes[str(i)].output_size for i in range(6)] == [128, 64, 64, 64, 64, 10]
    assert analysis.parameters == 8256 + 128 + 650


def test_parameters_match_order_of_connections_not_of_nodes():
    document = {**GOOD, "nodes": GOOD["nodes"][::-1]}
    assert check(document).parameters == check(GOOD).parameters == 20 * 128 + 128 + 128 * 3 + 3


def test_empty_canvas_needs_input_and_output():
    assert len(errors(check({"nodes": [], "edges": []}))) == 2


@pytest.mark.parametrize(
    ("document", "node_id"),
    [
        (chain(INPUT, INPUT, OUTPUT), "1"),
        (chain(INPUT, OUTPUT, OUTPUT), "1"),
        (chain(DENSE, INPUT, OUTPUT), "1"),
        (chain(INPUT, OUTPUT, DENSE), "1"),
        ({**GOOD, "edges": GOOD["edges"][:-1]}, "2"),
        ({**GOOD, "edges": GOOD["edges"][:-1]}, "3"),
        ({**GOOD, "edges": [*GOOD["edges"], {"source": "0", "target": "3"}]}, "3"),
    ],
)
def test_structure_errors(document, node_id):
    assert node_id in [found for found, _ in errors(check(document))]


@pytest.mark.parametrize("edge", [{"source": "2", "target": "1"}, {"source": "1", "target": "1"}])
def test_cycle(edge):
    analysis = check({**GOOD, "edges": [*GOOD["edges"], edge]})
    assert any("круг" in message for _, message in errors(analysis))
    assert analysis.nodes["1"].output_size is None


@pytest.mark.parametrize(
    ("task", "data", "bad_nodes"),
    [
        ("classification", None, []),
        ("classification", DataShape(features=20, classes=3), []),
        ("classification", DataShape(features=4, classes=3), ["0"]),
        ("classification", DataShape(features=20, classes=5), ["3"]),
        ("regression", None, ["3"]),
        ("regression", DataShape(features=20, classes=None), ["3"]),
    ],
)
def test_match_with_data(task, data, bad_nodes):
    assert [node_id for node_id, _ in errors(check(GOOD, task, data))] == bad_nodes


@pytest.mark.parametrize(("units", "is_valid"), [(1, True), (2, True), (3, False)])
def test_two_classes_allow_one_or_two_outputs(units, is_valid):
    document = chain(INPUT, DENSE, RELU, block("output", units=units))
    analysis = check(document, data=DataShape(features=20, classes=2))
    assert (errors(analysis) == []) is is_valid


@pytest.mark.parametrize(
    ("document", "node_id"),
    [
        (chain(INPUT, DENSE, DENSE, RELU, OUTPUT), "2"),
        (chain(INPUT, DENSE, OUTPUT), "2"),
        (chain(INPUT, OUTPUT), "1"),
        (chain(INPUT, DENSE, RELU, block("tanh"), OUTPUT), "3"),
        (chain(INPUT, DENSE, block("softmax"), OUTPUT), "2"),
        (chain(INPUT, block("flatten"), DENSE, RELU, OUTPUT), "1"),
    ],
)
def test_warnings_do_not_block(document, node_id):
    analysis = check(document)
    assert warnings(analysis) == [node_id]
    assert errors(analysis) == []


def test_one_gap_is_reported_only_at_its_ends():
    analysis = check({**GOOD, "edges": [GOOD["edges"][0], *GOOD["edges"][2:]]})
    assert [node_id for node_id, _ in errors(analysis)] == ["1", "2"]
    assert analysis.nodes["3"].output_size is None


def test_huge_network_is_refused():
    big = block("dense", units=10_000)
    assert errors(check(chain(INPUT, big, RELU, big, RELU, big, OUTPUT)))


@pytest.mark.parametrize(
    "document",
    [
        chain(block("dense", units=0)),
        chain(block("dense", units=1.5)),
        chain(block("dropout", rate=1)),
        chain(block("relu", units=5)),
        chain(block("conv")),
        {"nodes": [{"id": "a", **RELU}, {"id": "a", **RELU}], "edges": []},
        {"nodes": [{"id": "a", **RELU}], "edges": [{"source": "a", "target": "b"}]},
        {**GOOD, "edges": [GOOD["edges"][0]] * 2},
    ],
)
def test_malformed_documents_are_rejected(document):
    with pytest.raises(ValidationError):
        Architecture.model_validate(document)
