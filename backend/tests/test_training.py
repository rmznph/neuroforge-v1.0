import io
import threading
import time
import uuid
from contextlib import contextmanager
from types import SimpleNamespace

import numpy as np
import pytest
from conftest import FAST, RUNS
from sqlalchemy.orm import Session
from starlette.websockets import WebSocketDisconnect

from app.core import storage
from app.db.session import get_engine
from app.models import TrainingRun
from app.workers import training
from neural_core import Network
from neural_spec import Architecture

LONG = {**FAST, "epochs": 10_000}


@pytest.fixture
def queue(monkeypatch):
    """Runs wait here instead of being trained inside the request."""
    queued = []
    monkeypatch.setattr(training.train_run, "delay", queued.append)
    return queued


@pytest.fixture
def act(client, headers):
    def _act(run_id, action):
        return client.post(f"{RUNS}/{run_id}/{action}", headers=headers)

    return _act


def read(client, headers, run_id):
    return client.get(f"{RUNS}/{run_id}", headers=headers).json()


def metrics(client, headers, run_id):
    return client.get(f"{RUNS}/{run_id}/metrics", headers=headers).json()


def wait_for(condition):
    deadline = time.monotonic() + 15
    while not condition():
        assert time.monotonic() < deadline, "Timed out"
        time.sleep(0.02)


@pytest.fixture
def in_background(monkeypatch):
    """Train in a thread, like a worker, reporting after every epoch."""
    monkeypatch.setattr(training, "REPORT_SECONDS", 0)
    threads = []

    def _start(run_id):
        thread = threading.Thread(target=training.train_run, args=(run_id,))
        thread.start()
        threads.append(thread)
        return thread

    yield _start
    for thread in threads:
        thread.join(15)
        assert not thread.is_alive()


def stored_weights(client, headers, model, run_id):
    key = f"projects/{model['project_id']}/models/{model['id']}/runs/{run_id}/weights.npz"
    with np.load(io.BytesIO(storage.load(key))) as file:
        weights = dict(file)
    url = f"/api/v1/models/{model['id']}/versions/1"
    architecture = client.get(url, headers=headers).json()["architecture"]
    network = Network(Architecture.model_validate(architecture), model["task"])
    network.load_weights(weights)
    return network


@pytest.mark.parametrize("engine", ["numpy", "pytorch"])
def test_training_from_start_to_end(client, headers, model, launch, engine):
    if engine == "pytorch":
        pytest.importorskip("torch")
    net = model()
    response = launch(net, engine=engine, config={**FAST, "epochs": 30, "early_stopping": 30})
    assert response.status_code == 201, response.text
    run = read(client, headers, response.json()["id"])
    assert (run["status"], run["error"], run["epochs_done"]) == ("completed", None, 30)
    assert (run["number"], run["version_number"], run["engine"]) == (1, 1, engine)
    assert run["data"] == {
        "dataset": "signs",
        "target": "label",
        "rows": {"train": 84, "validation": 18, "test": 18},
    }
    assert run["environment"]["device"]["type"] == "cpu"
    assert run["seconds"] > 0
    epochs = metrics(client, headers, run["id"])
    assert [item["epoch"] for item in epochs] == list(range(1, 31))
    assert epochs[-1]["validation_accuracy"] > 0.9
    assert stored_weights(client, headers, net, run["id"]).weights
    last = {name: run["metrics"]["validation"][name] for name in ("accuracy", "loss")}
    assert last["accuracy"] == max(item["validation_accuracy"] for item in epochs[-3:])
    assert last["loss"] == pytest.approx(min(i["validation_loss"] for i in epochs), rel=1e-3)
    report = client.get(f"{RUNS}/{run['id']}/report", headers=headers).json()
    assert {name: split["rows"] for name, split in report["splits"].items()} == run["data"]["rows"]
    assert report["classes"] == ["no", "yes"]
    assert launch(net).json()["number"] == 2


def test_regression_predicts_in_original_units(client, headers, model, launch):
    net = model("price", "regression")
    run_id = launch(net, config={**FAST, "epochs": 100}).json()["id"]
    network = stored_weights(client, headers, net, run_id)
    [middle] = network.predict([[0.0, 0.0]])
    assert middle == pytest.approx(1_300_000, abs=60_000)


@pytest.mark.parametrize(
    ("changes", "status"),
    [
        ({"version_number": 9}, 404),
        ({"model_id": str(uuid.uuid4())}, 404),
        ({"engine": "abacus"}, 422),
        ({"config": {"epochs": 0}}, 422),
        ({"config": {"loss": "mse"}}, 409),
    ],
)
def test_wrong_settings_are_refused(model, launch, changes, status):
    assert launch(model(), **changes).status_code == status


def test_network_must_be_ready(client, headers, model, launch):
    net = model()
    url = f"/api/v1/models/{net['id']}"
    body = {"architecture": {"nodes": [], "edges": []}}
    client.post(f"{url}/versions", headers=headers, json=body)
    assert "ошибки" in launch(net, version_number=2).json()["detail"]
    client.put(f"{url}/data", headers=headers, json={"task": "classification"})
    assert "данные" in launch(net).json()["detail"]


def test_divergence_is_explained(client, headers, model, launch):
    config = {"epochs": 50, "optimizer": {"type": "sgd", "learning_rate": 10, "weight_decay": 1}}
    run = read(client, headers, launch(model("price", "regression"), config=config).json()["id"])
    assert run["status"] == "failed"
    assert "скорость обучения" in run["error"]
    assert run["epochs_done"] == len(metrics(client, headers, run["id"]))


def test_pause_and_resume_give_the_same_result(
    client, headers, model, launch, queue, act, in_background, monkeypatch
):
    net = model()
    config = {**FAST, "epochs": 60}
    whole, parts = (launch(net, config=config).json()["id"] for _ in range(2))
    training.train_run(whole)

    # The pause comes after the third epoch, whatever the speed of the computer.
    original = training._Reporter.add

    def add(self, result):
        if result.epoch == 3:
            assert act(parts, "pause").json()["command"] == "pause"
        return original(self, result)

    monkeypatch.setattr(training._Reporter, "add", add)
    in_background(parts).join(15)
    run = read(client, headers, parts)
    assert (run["status"], run["command"], run["epochs_done"]) == ("paused", None, 3)
    assert run["finished_at"] is None

    monkeypatch.setattr(training._Reporter, "add", original)
    assert act(parts, "resume").json()["status"] == "queued"
    training.train_run(queue[-1])
    assert read(client, headers, parts)["status"] == "completed"

    def losses(run_id):
        return [item["validation_loss"] for item in metrics(client, headers, run_id)]

    assert losses(parts) == losses(whole)


def test_stop_keeps_results(client, headers, model, launch, queue, act, in_background):
    net = model()
    run_id = launch(net, config=LONG).json()["id"]
    in_background(run_id)
    wait_for(lambda: read(client, headers, run_id)["epochs_done"] > 2)
    assert act(run_id, "stop").json()["command"] == "stop"
    wait_for(lambda: read(client, headers, run_id)["status"] == "stopped")
    run = read(client, headers, run_id)
    assert run["finished_at"]
    assert len(metrics(client, headers, run_id)) == run["epochs_done"] < 10_000
    assert stored_weights(client, headers, net, run_id).weights
    for action in ("pause", "stop", "resume"):
        assert act(run_id, action).status_code == 409


def test_queued_run_obeys_at_once(client, headers, model, launch, queue, act):
    run_id = launch(model()).json()["id"]
    assert act(run_id, "pause").json()["status"] == "paused"
    training.train_run(run_id)  # The old message must not start it.
    assert read(client, headers, run_id)["status"] == "paused"
    assert act(run_id, "resume").json()["status"] == "queued"
    assert act(run_id, "stop").json()["status"] == "stopped"
    training.train_run(run_id)
    assert read(client, headers, run_id)["epochs_done"] == 0


def test_lost_worker_is_noticed_and_the_run_continues(
    client, headers, model, launch, queue, act, monkeypatch
):
    run_id = launch(model(), config={**FAST, "epochs": 20}).json()["id"]
    monkeypatch.setattr(training, "CHECKPOINT_SECONDS", 0)
    original = training._Reporter.save_checkpoint

    class Killed(BaseException):
        pass

    def save(self):
        if self._trainer.epoch == 8:
            self.report()
            raise Killed
        original(self)

    monkeypatch.setattr(training._Reporter, "save_checkpoint", save)
    with pytest.raises(Killed):
        training.train_run(run_id)
    run = read(client, headers, run_id)
    assert (run["status"], run["epochs_done"], run["can_resume"]) == ("failed", 8, True)
    assert "прервалось" in run["error"]

    monkeypatch.setattr(training._Reporter, "save_checkpoint", original)
    act(run_id, "resume")
    training.train_run(run_id)
    run = read(client, headers, run_id)
    assert (run["status"], run["error"]) == ("completed", None)
    epochs = metrics(client, headers, run_id)
    assert [item["epoch"] for item in epochs] == list(range(1, 21))
    assert run["seconds"] == pytest.approx(sum(item["seconds"] for item in epochs))


def test_running_worker_is_not_taken_for_lost(
    client, headers, model, launch, queue, act, in_background
):
    run_id = launch(model(), config=LONG).json()["id"]
    in_background(run_id)
    wait_for(lambda: read(client, headers, run_id)["epochs_done"] > 0)
    for _ in range(20):
        assert read(client, headers, run_id)["status"] == "running"
    act(run_id, "stop")


def test_deletion_stops_the_worker(client, headers, model, launch, queue, in_background):
    net = model()
    run_id = launch(net, config=LONG).json()["id"]
    thread = in_background(run_id)
    wait_for(lambda: read(client, headers, run_id)["epochs_done"] > 0)
    assert client.delete(f"{RUNS}/{run_id}", headers=headers).status_code == 204
    thread.join(15)
    assert client.get(f"{RUNS}/{run_id}", headers=headers).status_code == 404


def test_deleted_data(client, headers, model, launch, queue):
    net = model()
    run_id = launch(net).json()["id"]
    client.delete(f"/api/v1/datasets/{net['dataset_id']}", headers=headers)
    training.train_run(run_id)
    run = read(client, headers, run_id)
    assert (run["status"], run["can_resume"]) == ("failed", False)
    assert "удалены" in run["error"]
    assert run["data"]["dataset"] == "signs"


def test_unavailable_queue(client, headers, model, launch, monkeypatch):
    def refuse(_):
        raise training.train_run.OperationalError

    monkeypatch.setattr(training.train_run, "delay", refuse)
    run = launch(model()).json()
    assert run["status"] == "failed"
    assert "Очередь" in run["error"]


@pytest.mark.parametrize("name", ["training", "celery"])
def test_waiting_runs_are_queued_again_after_a_restart(model, launch, queue, name):
    run_id = launch(model()).json()["id"]
    queue.clear()
    queues = SimpleNamespace(consume_from={name: None})
    worker = SimpleNamespace(app=SimpleNamespace(amqp=SimpleNamespace(queues=queues)))
    training.queue_waiting_runs(worker)
    assert queue == ([run_id] if name == "training" else [])


def test_old_results_are_evaluated_after_a_restart(client, headers, model, launch, monkeypatch):
    run_id = launch(model()).json()["id"]
    before = read(client, headers, run_id)["metrics"]
    with Session(get_engine()) as session:
        session.get(TrainingRun, uuid.UUID(run_id)).metrics = None
        session.commit()
    assert client.get(f"{RUNS}/{run_id}/report", headers=headers).status_code == 404
    queues = SimpleNamespace(consume_from={"training": None})
    training.queue_waiting_runs(
        SimpleNamespace(app=SimpleNamespace(amqp=SimpleNamespace(queues=queues)))
    )
    assert read(client, headers, run_id)["metrics"] == before


def test_failed_evaluation_keeps_the_training(client, headers, model, launch, monkeypatch):
    def fail(*_):
        raise MemoryError

    monkeypatch.setattr(training, "evaluate", fail)
    run = read(client, headers, launch(model()).json()["id"])
    assert (run["status"], run["metrics"]) == ("completed", None)


def test_name_and_note(client, headers, model, launch):
    url = f"{RUNS}/{launch(model()).json()['id']}"
    assert client.patch(url, headers=headers, json={"note": " Проба "}).json()["note"] == "Проба"
    run = client.patch(url, headers=headers, json={"name": "Первый"}).json()
    assert (run["name"], run["note"], run["model_name"]) == ("Первый", "Проба", "Net")
    assert client.patch(url, headers=headers, json={"name": "я" * 101}).status_code == 422


def test_restart_repeats_data_and_result(client, headers, model, launch, act):
    net = model()
    first = read(client, headers, launch(net).json()["id"])
    # The model has moved on to other data, but the experiment is repeated as it was.
    url = f"/api/v1/models/{net['id']}/data"
    client.put(url, headers=headers, json={"task": "regression"})
    response = act(first["id"], "restart")
    assert response.status_code == 201
    second = read(client, headers, response.json()["id"])
    assert second["number"] == 2
    for key in ("metrics", "config", "data", "task", "preparation_id"):
        assert second[key] == first[key]
    client.delete(f"/api/v1/datasets/{net['dataset_id']}", headers=headers)
    assert "удалены" in act(first["id"], "restart").json()["detail"]


def test_comparison(client, headers, model, launch, register, monkeypatch):
    net = model()
    monkeypatch.setattr("app.api.training.HISTORY_POINTS", 4)
    ids = [launch(net, config={**FAST, "epochs": n}).json()["id"] for n in (3, 10)]
    url = "/api/v1/experiments/compare"
    items = client.get(url, headers=headers, params={"run_id": ids}).json()
    assert [item["run"]["id"] for item in items] == ids
    assert [[p["epoch"] for p in i["history"]] for i in items] == [[1, 2, 3], [1, 4, 7, 10]]
    assert items[0]["architecture"]["nodes"]

    assert client.get(url, headers=headers, params={"run_id": ids[:1]}).status_code == 422
    stranger = register("stranger@example.com")
    assert client.get(url, headers=stranger, params={"run_id": ids}).status_code == 404
    other = launch(model("price", "regression")).json()["id"]
    response = client.get(url, headers=headers, params={"run_id": [ids[0], other]})
    assert response.status_code == 409


def test_runs_of_a_project(client, headers, model, launch, register):
    net = model()
    ids = [launch(net).json()["id"] for _ in range(2)]
    launch(model())
    params = {"project_id": net["project_id"]}
    runs = client.get(RUNS, headers=headers, params=params).json()
    assert [run["id"] for run in runs] == ids[::-1]
    stranger = register("stranger@example.com")
    assert client.get(RUNS, headers=stranger, params=params).json() == []
    assert client.get(RUNS, headers=headers).status_code == 422


def test_strangers_have_no_access(client, headers, model, launch, register):
    net = model()
    run_id = launch(net).json()["id"]
    stranger = register("stranger@example.com")
    params = {"model_id": net["id"]}
    assert client.get(RUNS, headers=stranger, params=params).json() == []
    body = {"model_id": net["id"], "version_number": 1, "engine": "numpy", "config": FAST}
    assert client.post(RUNS, headers=stranger, json=body).status_code == 404
    for method, path in [
        ("GET", ""),
        ("DELETE", ""),
        ("GET", "/metrics"),
        ("GET", "/report"),
        ("POST", "/restart"),
        ("POST", "/pause"),
        ("POST", "/resume"),
        ("POST", "/stop"),
    ]:
        assert client.request(method, f"{RUNS}/{run_id}{path}", headers=stranger).status_code == 404
    patch = client.patch(f"{RUNS}/{run_id}", headers=stranger, json={"name": "x"})
    assert patch.status_code == 404
    with watch(client, stranger, run_id) as socket:
        assert closing_code(socket) == 4404


@contextmanager
def watch(client, headers, run_id, after=0):
    with client.websocket_connect(f"/api/v1/ws/training/{run_id}") as socket:
        token = headers["Authorization"].removeprefix("Bearer ")
        socket.send_json({"token": token, "after": after})
        yield socket


def closing_code(socket):
    with pytest.raises(WebSocketDisconnect) as closed:
        while True:
            socket.receive_json()
    return closed.value.code


def test_websocket_sends_epochs_until_the_end(client, headers, model, launch, queue, in_background):
    run_id = launch(model(), config={**FAST, "epochs": 40}).json()["id"]
    with watch(client, headers, run_id) as socket:
        first = socket.receive_json()
        assert (first["run"]["status"], first["epochs"]) == ("queued", [])
        in_background(run_id)
        epochs, status = [], None
        while status != "completed":
            update = socket.receive_json()
            status = update["run"]["status"]
            epochs += [item["epoch"] for item in update["epochs"]]
        assert epochs == list(range(1, 41))
        assert closing_code(socket) == 1000
    with watch(client, headers, run_id, after=38) as socket:
        assert [item["epoch"] for item in socket.receive_json()["epochs"]] == [39, 40]


@pytest.mark.parametrize("message", ["{}", "not json", '{"token": "wrong"}'])
def test_websocket_needs_a_token(client, headers, model, launch, message):
    run_id = launch(model()).json()["id"]
    with client.websocket_connect(f"/api/v1/ws/training/{run_id}") as socket:
        socket.send_text(message)
        assert closing_code(socket) == 4401


def test_files_disappear_with_the_model(client, headers, model, launch):
    net = model()
    run_id = launch(net).json()["id"]
    client.delete(f"/api/v1/models/{net['id']}", headers=headers)
    with Session(get_engine()) as session:
        assert session.get(TrainingRun, uuid.UUID(run_id)) is None
    with pytest.raises(Exception, match="NoSuchKey|No such file"):
        stored_weights(client, headers, net, run_id)


@pytest.mark.parametrize("engine", ["numpy", "pytorch"])
def test_network_can_be_watched(client, headers, model, launch, engine):
    if engine == "pytorch":
        pytest.importorskip("torch")
    net = model()
    run_id = launch(net, engine=engine).json()["id"]
    with watch(client, headers, run_id) as socket:
        layers = socket.receive_json()["network"]["layers"]
    weights = stored_weights(client, headers, net, run_id).weights
    assert layers[0]["size"] == 2
    assert layers[0]["values"] is not None
    for before, layer in zip(layers, layers[1:], strict=False):
        real = weights[f"{layer['id']}.weight"][before["neurons"]][:, layer["neurons"]]
        np.testing.assert_allclose(layer["weights"], real, rtol=1e-3)


def test_network_of_an_old_run_is_made_from_its_weights(client, headers, model, launch):
    run_id = launch(model()).json()["id"]
    with Session(get_engine()) as session:
        session.get_one(TrainingRun, uuid.UUID(run_id)).network = None
        session.commit()
    with watch(client, headers, run_id) as socket:
        layers = socket.receive_json()["network"]["layers"]
    assert layers[1]["weights"]
    assert layers[1]["values"] is None


def test_training_can_be_watched_again(
    client, headers, model, launch, queue, act, in_background, monkeypatch
):
    net = model()
    run_id = launch(net, config={**FAST, "epochs": 100}).json()["id"]
    url = f"/api/v1/training-runs/{run_id}/frames"
    assert client.get(url, headers=headers).json() == []

    original = training._Reporter.add

    def add(self, result):
        if result.epoch == 20:
            act(run_id, "pause")
        return original(self, result)

    monkeypatch.setattr(training._Reporter, "add", add)
    in_background(run_id).join(15)
    paused = client.get(url, headers=headers).json()
    assert paused[-1]["epoch"] <= 20

    monkeypatch.setattr(training._Reporter, "add", original)
    act(run_id, "resume")
    training.train_run(queue[-1])
    frames = client.get(url, headers=headers).json()
    # The frames made before the pause are kept, and the first epochs are filmed in detail.
    assert frames[: len(paused)] == paused
    epochs = [frame["epoch"] for frame in frames]
    assert epochs == sorted(training.frame_epochs(100))
    assert epochs[:3] == [1, 2, 3]
    assert epochs[-1] == 100
    assert frames[0]["layers"][1]["weights"] != frames[-1]["layers"][1]["weights"]
