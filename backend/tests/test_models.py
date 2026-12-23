import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

MODELS = "/api/v1/models"
CSV = "size,color,label\n" + "".join(
    f"{i},{'red' if i % 2 else 'blue'},{'abc'[i % 3]}\n" for i in range(60)
)


@pytest.fixture
def headers(register):
    return register()


def new_project(client, headers):
    return client.post("/api/v1/projects", headers=headers, json={"name": "P"}).json()["id"]


@pytest.fixture
def project_id(client, headers):
    return new_project(client, headers)


@pytest.fixture
def preparation(client, headers, project_id):
    """Prepared data with 3 input values (size, color=blue, color=red) and 3 classes."""
    dataset = client.post(
        "/api/v1/datasets",
        headers=headers,
        data={"project_id": project_id},
        files={"file": ("shapes.csv", CSV)},
    ).json()
    config = {
        "task": "classification",
        "target": "label",
        "features": [{"kind": "numeric", "name": "size"}, {"kind": "categorical", "name": "color"}],
    }
    url = f"/api/v1/datasets/{dataset['id']}/preparations"
    preparation = client.post(url, headers=headers, json=config).json()
    return {"id": preparation["id"], "dataset_id": dataset["id"]}


@pytest.fixture
def create(client, headers, project_id):
    def _create(headers=headers, **changes):
        body = {"project_id": project_id, "name": "Net", "task": "classification", **changes}
        return client.post(MODELS, headers=headers, json=body)

    return _create


def architecture_of(client, headers, model_id, number=1):
    url = f"{MODELS}/{model_id}/versions/{number}"
    return client.get(url, headers=headers).json()["architecture"]


def validate(client, headers, model_id, architecture):
    url = f"{MODELS}/{model_id}/validate"
    return client.post(url, headers=headers, json={"architecture": architecture})


def test_prepared_data_can_be_chosen(client, headers, project_id, preparation):
    params = {"project_id": project_id}
    [item] = client.get("/api/v1/preparations", headers=headers, params=params).json()
    assert item["id"] == preparation["id"]
    assert (item["dataset_name"], item["target"]) == ("shapes", "label")
    assert (item["features"], item["classes"]) == (3, 3)


def test_starter_network_fits_the_data(client, headers, create, preparation):
    model = create(task=None, preparation_id=preparation["id"]).json()
    assert model["task"] == "classification"
    architecture = architecture_of(client, headers, model["id"])
    analysis = validate(client, headers, model["id"], architecture).json()
    assert analysis["issues"] == []
    assert analysis["parameters"] == (3 * 64 + 64) + (64 * 32 + 32) + (32 * 3 + 3)


@pytest.mark.parametrize("task", ["classification", "regression"])
def test_starter_network_without_data(client, headers, create, task):
    model = create(task=task).json()
    architecture = architecture_of(client, headers, model["id"])
    assert validate(client, headers, model["id"], architecture).json()["issues"] == []


@pytest.mark.parametrize(
    "data", [{"task": None}, {"preparation_id": str(uuid.uuid4())}, {"task": "magic"}]
)
def test_data_or_task_is_required(create, data):
    assert create(**data).status_code == 422


def test_data_must_belong_to_the_project(client, headers, create, preparation):
    other_project = new_project(client, headers)
    body = {"task": None, "preparation_id": preparation["id"], "project_id": other_project}
    assert create(**body).status_code == 409


def test_changing_data_changes_the_checks(client, headers, create, preparation):
    model_id = create(task="regression").json()["id"]
    body = {"preparation_id": preparation["id"]}
    changed = client.put(f"{MODELS}/{model_id}/data", headers=headers, json=body).json()
    assert changed["task"] == "classification"
    architecture = architecture_of(client, headers, model_id)
    issues = validate(client, headers, model_id, architecture).json()["issues"]
    assert [issue["severity"] for issue in issues] == ["error", "error"]


def test_model_survives_deletion_of_its_data(client, headers, create, preparation):
    model_id = create(task=None, preparation_id=preparation["id"]).json()["id"]
    client.delete(f"/api/v1/datasets/{preparation['dataset_id']}", headers=headers)
    model = client.get(f"{MODELS}/{model_id}", headers=headers).json()
    assert (model["preparation_id"], model["task"]) == (None, "classification")


def test_versions(client, headers, create):
    model_id = create().json()["id"]
    url = f"{MODELS}/{model_id}/versions"
    first = architecture_of(client, headers, model_id)
    draft = {"nodes": first["nodes"][:2], "edges": []}
    saved = client.post(url, headers=headers, json={"architecture": draft})
    assert (saved.status_code, saved.json()["number"]) == (201, 2)
    assert [item["number"] for item in client.get(url, headers=headers).json()] == [2, 1]
    assert architecture_of(client, headers, model_id, 1) == first
    assert architecture_of(client, headers, model_id, 2) == draft
    assert client.get(f"{url}/3", headers=headers).status_code == 404


def test_parallel_saves_get_different_numbers(client, headers, create):
    model_id = create().json()["id"]
    body = {"architecture": {"nodes": [], "edges": []}}

    def save(_):
        return client.post(f"{MODELS}/{model_id}/versions", headers=headers, json=body)

    with ThreadPoolExecutor(5) as pool:
        numbers = [response.json()["number"] for response in pool.map(save, range(5))]
    assert sorted(numbers) == [2, 3, 4, 5, 6]


def test_malformed_architecture_is_rejected(client, headers, create):
    model_id = create().json()["id"]
    broken = {"nodes": [], "edges": [{"source": "a", "target": "b"}]}
    assert validate(client, headers, model_id, broken).status_code == 422


def test_strangers_have_no_access(client, headers, project_id, create, preparation, register):
    model_id = create().json()["id"]
    stranger = register("stranger@example.com")
    params = {"project_id": project_id}
    assert client.get(MODELS, headers=stranger, params=params).json() == []
    assert client.get("/api/v1/preparations", headers=stranger, params=params).json() == []
    assert create(headers=stranger).status_code == 404
    body = {"architecture": {"nodes": [], "edges": []}}
    for method, path, json in [
        ("GET", "", None),
        ("DELETE", "", None),
        ("PUT", "/data", {"task": "regression"}),
        ("POST", "/validate", body),
        ("GET", "/versions", None),
        ("POST", "/versions", body),
        ("GET", "/versions/1", None),
    ]:
        response = client.request(method, f"{MODELS}/{model_id}{path}", headers=stranger, json=json)
        assert response.status_code == 404, (method, path)


def test_delete(client, headers, project_id, create):
    model_id = create().json()["id"]
    assert client.delete(f"{MODELS}/{model_id}", headers=headers).status_code == 204
    assert client.get(MODELS, headers=headers, params={"project_id": project_id}).json() == []
