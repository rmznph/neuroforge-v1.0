"""The whole way of a user against running containers, from registration to an exported model.

    docker compose up --build --wait
    python scripts/e2e.py [http://localhost:8080]

It leaves a new user with a random address in the database. Needs only the standard library.
"""

import io
import json
import sys
import time
import urllib.request
import uuid
import zipfile
from pathlib import Path

SITE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
IRIS = Path(__file__).resolve().parents[1] / "datasets/examples/iris.csv"
headers = {}


def call(method, path, body=None, form=None):
    """Send JSON, or a form with the file, and return the content of the answer."""
    data, extra = None, {}
    if form is not None:
        boundary = uuid.uuid4().hex
        parts = [f'name="{name}"\r\n\r\n{value}' for name, value in form.items()]
        parts.append(f'name="file"; filename="iris.csv"\r\n\r\n{IRIS.read_text("utf-8")}')
        lines = [f"--{boundary}\r\nContent-Disposition: form-data; {part}\r\n" for part in parts]
        data = "".join([*lines, f"--{boundary}--\r\n"]).encode()
        extra = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
    elif body is not None:
        data = json.dumps(body).encode()
        extra = {"Content-Type": "application/json"}
    request = urllib.request.Request(f"{SITE}/api/v1{path}", data, headers | extra, method=method)
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def ask(*args, **kwargs):
    return json.loads(call(*args, **kwargs))


def wait(read, done, failed="failed"):
    deadline = time.monotonic() + 120
    while (item := read())["status"] != done:
        assert item["status"] != failed, item
        assert time.monotonic() < deadline, f"Timed out: {item}"
        time.sleep(0.5)
    return item


def check_engine(engine, model):
    version = ask("GET", f"/models/{model['id']}/versions/1")
    body = {"architecture": version["architecture"]}
    checked = ask("POST", f"/models/{model['id']}/validate", body)
    assert not [issue for issue in checked["issues"] if issue["severity"] == "error"], checked

    config = {"epochs": 100, "optimizer": {"type": "adam", "learning_rate": 0.01}}
    body = {"model_id": model["id"], "version_number": 1, "engine": engine, "config": config}
    run_id = ask("POST", "/training-runs", body)["id"]
    run = wait(lambda: ask("GET", f"/training-runs/{run_id}"), "completed")
    assert run["metrics"]["test"]["accuracy"] > 0.8, run["metrics"]

    saved = ask("POST", "/registry/models", {"run_id": run_id, "name": f"Iris {engine}"})
    row = {
        "sepal_length_cm": 5.1,
        "sepal_width_cm": 3.5,
        "petal_length_cm": 1.4,
        "petal_width_cm": 0.2,
    }
    answer = ask("POST", f"/inference/{saved['id']}", {"rows": [row]})
    assert answer["predictions"][0]["class"] == "setosa", answer
    table = ask("POST", f"/inference/{saved['id']}/file", form={})
    assert table["rows"] == 150 and table["metrics"]["accuracy"] > 0.8, table["metrics"]

    for file_format in saved["formats"]:
        content = call("GET", f"/registry/models/{saved['id']}/export?format={file_format}")
        assert content, file_format
        if file_format == "zip":
            names = zipfile.ZipFile(io.BytesIO(content)).namelist()
            assert "exported_model/inference.py" in names, names
    print(f"{engine}: trained, saved, predicted, exported to {', '.join(saved['formats'])}")


def register():
    user = {
        "email": f"{uuid.uuid4().hex}@example.com",
        "name": "E2E",
        "password": uuid.uuid4().hex,
    }
    return ask("POST", "/auth/register", user)["access_token"]


def main(token=None, engines=("numpy", "pytorch")):
    headers["Authorization"] = f"Bearer {token or register()}"
    project = ask("POST", "/projects", {"name": "Iris"})["id"]

    dataset = ask("POST", "/datasets", form={"project_id": project})["id"]
    wait(lambda: ask("GET", f"/datasets/{dataset}")["version"], "ready")
    columns = ["sepal_length_cm", "sepal_width_cm", "petal_length_cm", "petal_width_cm"]
    features = [{"kind": "numeric", "name": name} for name in columns]
    config = {"task": "classification", "target": "species", "features": features}
    ask("POST", f"/datasets/{dataset}/preparations", config)
    prepared = wait(lambda: ask("GET", f"/datasets/{dataset}/preparations")[0], "ready")

    body = {"project_id": project, "name": "Net", "preparation_id": prepared["id"]}
    model = ask("POST", "/models", body)
    for engine in engines:
        check_engine(engine, model)
    board = ask("GET", "/dashboard")
    count = len(engines)
    assert (board["runs"], board["saved_models"], board["failed"]) == (count, count, []), board
    return model["id"]


if __name__ == "__main__":
    main()
