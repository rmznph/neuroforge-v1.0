import csv
import io
import json
import subprocess
import sys
import uuid
import zipfile
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import pandas as pd
import pytest
from conftest import CSV, FAST
from sqlalchemy.orm import Session

from app.core import storage
from app.db.session import get_engine
from app.models import SavedModel
from app.services.export.onnx import to_onnx
from app.services.inference import predict
from app.workers import training
from neural_core import Network
from neural_spec import Architecture, initial_weights

REGISTRY = "/api/v1/registry/models"
INFERENCE = "/api/v1/inference"
ENGINES = ["numpy", "pytorch"]
GOOD = {**FAST, "epochs": 60}
ROWS = [{"x": -50, "noise": 3}, {"x": 55.5, "noise": 10}]


def finished_run(launch, model, engine="numpy"):
    if engine == "pytorch":
        pytest.importorskip("torch")
    response = launch(model, engine=engine, config=GOOD)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def save(client, headers):
    def _save(run, name="Signs", **fields):
        body = {"run_id": run["id"], "name": name, **fields}
        return client.post(REGISTRY, headers=headers, json=body)

    return _save


@pytest.fixture
def saved(launch, model, save):
    """A saved model with the wanted task and engine."""

    def _saved(engine="numpy", target="label", task="classification"):
        response = save(finished_run(launch, model(target, task), engine))
        assert response.status_code == 201, response.text
        return response.json()

    return _saved


@pytest.fixture
def ask(client, headers):
    def _ask(saved, *rows):
        url = f"{INFERENCE}/{saved['id']}"
        return client.post(url, headers=headers, json={"rows": rows})

    return _ask


@pytest.fixture
def upload(client, headers):
    def _upload(saved, content, name="new.csv"):
        url = f"{INFERENCE}/{saved['id']}/file"
        return client.post(url, headers=headers, files={"file": (name, content)})

    return _upload


@pytest.fixture
def download(client, headers):
    def _download(saved, file_format="zip"):
        params = {"format": file_format}
        return client.get(f"{REGISTRY}/{saved['id']}/export", headers=headers, params=params)

    return _download


# --- Registry


def test_versions(client, headers, model, launch, save):
    network = model()
    run = finished_run(launch, network)
    first = save(run, description="First").json()
    assert (first["name"], first["version"], first["run_id"]) == ("Signs", 1, run["id"])
    assert first["metrics"]["test"]["accuracy"] > 0.9
    assert first["training"]["epochs_done"] == 60
    assert first["architecture"]["nodes"][0]["features"] == 2
    second = save(run).json()
    assert second["version"] == 2
    save(run, name="Other")

    # A new name belongs to every version, and must be free.
    url = f"{REGISTRY}/{second['id']}"
    assert client.patch(url, headers=headers, json={"name": "Other"}).status_code == 409
    changed = client.patch(url, headers=headers, json={"name": "New", "description": "D"}).json()
    assert (changed["name"], changed["version"], changed["description"]) == ("New", 2, "D")
    params = {"project_id": network["project_id"]}
    names = [
        (m["name"], m["version"])
        for m in client.get(REGISTRY, headers=headers, params=params).json()
    ]
    assert names == [("New", 2), ("New", 1), ("Other", 1)]

    assert client.delete(url, headers=headers).status_code == 204
    assert client.get(url, headers=headers).status_code == 404
    with pytest.raises(Exception, match="NoSuchKey|No such file"):
        prefix = f"projects/{network['project_id']}/registry/{second['id']}/"
        storage.load(f"{prefix}weights.npz")


def test_only_finished_runs_are_saved(client, headers, model, launch, save, monkeypatch):
    network = model()
    run = finished_run(launch, network)
    monkeypatch.setattr(training.train_run, "delay", lambda run_id: None)
    assert save(launch(network).json()).status_code == 409

    client.delete(f"/api/v1/datasets/{network['dataset_id']}", headers=headers)
    response = save(run)
    assert response.status_code == 409
    assert "удалены" in response.json()["detail"]


def test_saved_model_does_not_depend_on_its_origin(
    client, headers, model, launch, save, ask, download
):
    network = model()
    saved = save(finished_run(launch, network)).json()
    assert client.delete(f"/api/v1/models/{network['id']}", headers=headers).status_code == 204
    client.delete(f"/api/v1/datasets/{network['dataset_id']}", headers=headers)

    kept = client.get(f"{REGISTRY}/{saved['id']}", headers=headers).json()
    assert kept["run_id"] is None
    assert ask(saved, *ROWS).status_code == 200
    assert download(saved).status_code == 200


def test_strangers_have_no_access(client, headers, saved, register):
    model = saved()
    stranger = register("eve@example.com")
    url = f"{REGISTRY}/{model['id']}"
    predict_url = f"{INFERENCE}/{model['id']}"
    file = {"file": ("new.csv", CSV)}
    responses = [
        client.get(url, headers=stranger),
        client.patch(url, headers=stranger, json={"name": "Mine"}),
        client.delete(url, headers=stranger),
        client.get(f"{url}/export", headers=stranger),
        client.post(predict_url, headers=stranger, json={"rows": ROWS}),
        client.post(f"{predict_url}/file", headers=stranger, files=file),
        client.post(REGISTRY, headers=stranger, json={"run_id": model["run_id"], "name": "Mine"}),
    ]
    assert [response.status_code for response in responses] == [404] * 7
    params = {"project_id": model["project_id"]}
    assert client.get(REGISTRY, headers=stranger, params=params).json() == []
    assert client.get(REGISTRY, params=params).status_code == 401


# --- Predictions


@pytest.mark.parametrize("engine", ENGINES)
def test_classification(saved, ask, engine):
    model = saved(engine)
    body = ask(model, *ROWS).json()
    assert body["model_id"] == model["id"]
    assert body["inference_time_ms"] > 0
    assert body["warnings"] == []
    first, second = body["predictions"]
    assert (first["class"], second["class"]) == ("no", "yes")
    assert first["probabilities"].keys() == {"no", "yes"}
    assert sum(first["probabilities"].values()) == pytest.approx(1)
    assert first["confidence"] == first["probabilities"]["no"] > 0.9
    assert "value" not in first and "error" not in first


@pytest.mark.parametrize("engine", ENGINES)
def test_regression(saved, ask, engine):
    model = saved(engine, target="price", task="regression")
    (prediction,) = ask(model, {"x": 0, "noise": 6}).json()["predictions"]
    assert prediction.keys() == {"value"}
    # The price grows from 1 000 000 to 1 595 000.
    assert prediction["value"] == pytest.approx(1_300_000, abs=150_000)


def test_signal_goes_through_the_network(client, headers, saved):
    model = saved()
    url = f"{INFERENCE}/{model['id']}"
    assert "network" not in client.post(url, headers=headers, json={"rows": ROWS}).json()
    body = client.post(url, headers=headers, json={"rows": ROWS, "trace": True}).json()
    layers = body["network"]["layers"]
    assert layers[0]["values"][0] < 0
    shares = np.exp(layers[-1]["values"])
    [no, yes] = shares / shares.sum()
    assert body["predictions"][0]["probabilities"] == pytest.approx(
        {"no": no, "yes": yes}, abs=1e-3
    )
    # The screen offers the values that were met in training.
    x = model["transform"]["features"][0]
    assert -100 <= x["low"] < x["high"] <= 100
    bad = client.post(url, headers=headers, json={"rows": [{"x": "a"}], "trace": True}).json()
    assert "network" not in bad


def test_bad_rows_do_not_spoil_the_others(saved, ask):
    body = ask(saved(), {"x": "abc"}, {}, ROWS[1], {"x": "", "noise": "7"}).json()
    broken, empty, good, blank = body["predictions"]
    assert broken == {"error": "В столбце «x» должно быть число."}
    # Missing values are filled in as they were in training.
    assert "class" in empty and "class" in blank
    assert good["class"] == "yes"


@pytest.mark.parametrize("rows", [[], [{}] * 1001, [{"x": [1]}], [{"x": "a" * 1001}]])
def test_wrong_requests(saved, ask, rows):
    assert ask(saved(), *rows).status_code == 422


def test_huge_number_is_explained(saved, ask):
    response = ask(saved(), {"x": 1e300, "noise": 1})
    assert response.status_code == 409
    assert "слишком большие" in response.json()["detail"]


@pytest.mark.parametrize("target", ["label", "price"])
def test_file_with_true_answers(saved, upload, target):
    task = "classification" if target == "label" else "regression"
    model = saved(target=target, task=task)
    result = upload(model, CSV).json()
    assert (result["rows"], result["failed"], len(result["preview"])) == (120, 0, 100)
    quality = result["metrics"]["accuracy" if target == "label" else "r2"]
    assert quality > 0.8

    rows = list(csv.DictReader(io.StringIO(result["csv"]), delimiter=";"))
    assert len(rows) == 120
    assert list(rows[0]) == result["columns"]
    assert rows[0]["x"] == "-60" and rows[0]["Ответ сети"] == str(
        result["preview"][0][result["columns"].index("Ответ сети")]
    ).replace(".", ",")

    # The result can be uploaded again.
    again = upload(model, result["csv"]).json()
    assert again["columns"] == result["columns"]


def test_file_without_answers_and_with_bad_rows(saved, upload):
    result = upload(saved(), "x;noise\n-40,5;1\nabc;2\n;3\n50,5;4\n").json()
    assert result["metrics"] is None
    assert (result["rows"], result["failed"]) == (4, 1)
    answers = [dict(zip(result["columns"], row, strict=True)) for row in result["preview"]]
    assert [row["Ответ сети"] for row in answers][::3] == ["no", "yes"]
    assert answers[1]["Ответ сети"] is None
    assert answers[1]["Почему нет ответа"] == "В столбце «x» должно быть число."


@pytest.mark.parametrize(
    ("content", "name", "status"),
    [
        ("x\n1\n", "new.csv", 409),
        ("", "new.csv", 409),
        ("x,noise\n1,1\n", "new.exe", 409),
        ("x,noise\n1,1\n", "new.xlsx", 409),
        ("x" * (10 * 1024 * 1024 + 1), "new.csv", 413),
        ("x,noise\n" + "1,1\n" * 100_001, "new.csv", 409),
    ],
)
def test_unsuitable_files(saved, upload, content, name, status):
    response = upload(saved(), content, name)
    assert response.status_code == status
    assert isinstance(response.json()["detail"], str)


SHOP = "city,size,floor,bought\n" + "".join(
    f"{['Омск', 'Тверь', 'Уфа'][i % 3]},{i % 7},{1 + i % 2},{int(i % 3 == 0)}\n" for i in range(90)
)


@pytest.fixture
def shop(client, headers, launch, save):
    """A model with text categories, categories written as numbers and a filled gap."""

    def _shop(engine="numpy"):
        project = client.post("/api/v1/projects", headers=headers, json={"name": "Shop"}).json()
        dataset = client.post(
            "/api/v1/datasets",
            headers=headers,
            data={"project_id": project["id"]},
            files={"file": ("shop.csv", SHOP)},
        ).json()
        features = [
            {"kind": "categorical", "name": "city", "missing": "drop_rows"},
            {"kind": "numeric", "name": "size", "scaling": "minmax"},
            {"kind": "categorical", "name": "floor", "encoding": "label"},
        ]
        preparation = client.post(
            f"/api/v1/datasets/{dataset['id']}/preparations",
            headers=headers,
            json={"task": "classification", "target": "bought", "features": features},
        ).json()
        body = {
            "project_id": project["id"],
            "name": "Shop",
            "preparation_id": preparation["id"],
        }
        network = client.post("/api/v1/models", headers=headers, json=body).json()
        return save(finished_run(launch, network, engine), name="Магазин").json()

    return _shop


def test_categories(shop, ask):
    model = shop()
    good = {"city": "Омск", "size": 3, "floor": 1}
    body = ask(
        model, good, {**good, "floor": "1"}, {**good, "city": "Уфа"}, {**good, "city": None}
    ).json()
    number, text, other, missing = body["predictions"]
    assert number == text
    assert (number["class"], other["class"]) == ("1", "0")
    assert missing == {"error": "Не заполнен столбец «city»."}
    assert body["warnings"] == []

    body = ask(model, {**good, "city": "Рим"}).json()
    assert "class" in body["predictions"][0]
    assert "«city»" in body["warnings"][0]


# --- Export


def test_strange_format(download, saved):
    model = saved()
    assert model["formats"] == ["zip", "onnx", "npz", "json"]
    assert download(model, "exe").status_code == 422
    assert download(model, "pth").status_code == 409


@pytest.mark.parametrize("engine", ENGINES)
def test_package_works_on_its_own(shop, ask, download, tmp_path, engine):
    model = shop(engine)
    response = download(model)
    assert response.headers["content-type"] == "application/zip"
    assert response.headers["content-disposition"].endswith("v1.zip".replace(" ", "%20"))
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        archive.extractall(tmp_path)
    folder = tmp_path / "exported_model"
    weights = "weights.pth" if engine == "pytorch" else "weights.npz"
    assert {path.name for path in folder.iterdir()} == {
        "architecture.json",
        weights,
        "preprocessing.json",
        "metrics.json",
        "metadata.json",
        "requirements.txt",
        "inference.py",
        "network.py",
    }
    assert json.loads((folder / "metadata.json").read_text("utf-8"))["name"] == "Магазин"

    rows = [
        {"city": "Омск", "size": 3, "floor": 1},
        {"city": "Рим", "size": 6, "floor": 2},
        {"city": "Уфа", "floor": "2"},
    ]
    expected = ask(model, *rows).json()["predictions"]
    # The package must not need anything from this repository.
    (tmp_path / "data.csv").write_text("city;size;floor\nОмск;3;1\nРим;6;2\nУфа;;2\n", "utf-8")
    process = subprocess.run(
        [sys.executable, str(folder / "inference.py"), "data.csv", "result.csv"],
        cwd=tmp_path,
        capture_output=True,
        text=True,
    )
    assert process.returncode == 0, process.stderr
    with open(tmp_path / "result.csv", encoding="utf-8-sig", newline="") as file:
        results = list(csv.DictReader(file, delimiter=";"))
    assert [row["prediction"] for row in results] == [p["class"] for p in expected]
    for row, prediction in zip(results, expected, strict=True):
        assert float(row["confidence"]) == pytest.approx(prediction["confidence"], abs=1e-5)


ACTIVATIONS = ["relu", "leaky_relu", "sigmoid", "tanh", "gelu", "softmax"]


@pytest.mark.parametrize(
    ("task", "units"), [("classification", 1), ("classification", 3), ("regression", 1)]
)
def test_every_block_gives_the_same_answers_everywhere(task, units, tmp_path):
    """ONNX and the code of the package against NumPy Core."""
    blocks = [{"type": "input", "features": 4}, {"type": "flatten"}]
    for name in ACTIVATIONS:
        blocks += [{"type": "dense", "units": 5}, {"type": "batch_norm"}, {"type": name}]
    blocks += [{"type": "dropout", "rate": 0.5}, {"type": "output", "units": units}]
    architecture = Architecture.model_validate(
        {
            "nodes": [{"id": f"n{i}", **block} for i, block in enumerate(blocks)],
            "edges": [{"source": f"n{i}", "target": f"n{i + 1}"} for i in range(len(blocks) - 1)],
        }
    )
    rng = np.random.default_rng(0)
    weights = {
        name: value + rng.uniform(0.1, 0.5, value.shape)
        for name, value in initial_weights(architecture, task, 1).items()
    }
    network = Network(architecture, task)
    network.load_weights(weights)
    x = rng.normal(size=(20, 4)).astype(np.float32)
    raw = network.output(x)
    expected = raw if task == "regression" else network.probabilities(x)

    names = ["Рост", "b", "c", "d"]
    classes = None if task == "regression" else ["a", "b", "c"][: max(units, 2)]
    content = to_onnx(architecture, task, weights, names, classes)
    (answers,) = onnxruntime.InferenceSession(content).run(None, {"features": x})
    np.testing.assert_allclose(answers, expected, rtol=1e-3, atol=1e-5)
    metadata = {p.key: p.value for p in onnx.load_from_string(content).metadata_props}
    assert json.loads(metadata["features"]) == names

    np.savez(tmp_path / "weights.npz", **weights)
    package = Path(sys.modules["app.services.export"].__file__).parent / "package"
    scope = {"__name__": "network"}
    exec((package / "network_numpy.py").read_text("utf-8"), scope)
    packaged = scope["Network"](architecture.model_dump(mode="json"), tmp_path)(x)
    np.testing.assert_allclose(packaged, raw, rtol=1e-9)


@pytest.mark.parametrize("engine", ENGINES)
def test_onnx_and_weights_of_a_saved_model(saved, download, engine):
    model = saved(engine)
    with Session(get_engine()) as session:
        stored = session.get_one(SavedModel, uuid.UUID(model["id"]))
        expected = predict(stored, pd.DataFrame(ROWS)).output
        scales = [(f["offset"], f["scale"]) for f in stored.transform["features"]]
    x = np.array([[r["x"], r["noise"]] for r in ROWS], dtype=np.float64)
    prepared = (x - [o for o, _ in scales]) / [s for _, s in scales]
    session = onnxruntime.InferenceSession(download(model, "onnx").content)
    (answers,) = session.run(None, {"features": prepared.astype(np.float32)})
    np.testing.assert_array_equal(answers.argmax(axis=1), [0, 1])
    shares = np.exp(expected) / np.exp(expected).sum(axis=1, keepdims=True)
    if expected.shape[1] > 1:
        np.testing.assert_allclose(answers, shares, atol=1e-5)

    assert download(model, "json").json() == model["architecture"]
    with np.load(io.BytesIO(download(model, "npz").content), allow_pickle=False) as file:
        assert len(file.files) > 0
    if engine == "pytorch":
        import torch

        state = torch.load(io.BytesIO(download(model, "pth").content), weights_only=True)
        assert "0.weight" in state


# --- Dashboard


def test_dashboard(client, headers, model, launch, save, register):
    def read(who=headers):
        return client.get("/api/v1/dashboard", headers=who).json()

    empty = {
        **dict.fromkeys(["projects", "datasets", "runs", "saved_models", "epochs", "seconds"], 0),
        "latest": [],
        "failed": [],
    }
    assert read() == empty
    network = model()
    run = launch(network).json()
    save(run)
    broken = launch(
        model("price", "regression"),
        config={"epochs": 50, "optimizer": {"type": "sgd", "learning_rate": 10, "weight_decay": 1}},
    ).json()
    board = read()
    assert (board["projects"], board["datasets"], board["runs"], board["saved_models"]) == (
        2,
        2,
        2,
        1,
    )
    assert board["epochs"] >= 5 and board["seconds"] > 0
    assert [item["id"] for item in board["latest"]] == [broken["id"], run["id"]]
    assert [item["id"] for item in board["failed"]] == [broken["id"]]
    assert read(register("eve@example.com")) == empty
