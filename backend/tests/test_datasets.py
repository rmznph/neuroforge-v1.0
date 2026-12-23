import io
import uuid

import numpy as np
import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core import storage
from app.core.config import get_settings
from app.db.session import get_engine
from app.models import DatasetVersion, PreprocessingConfig
from app.services import datasets as service
from app.workers import tasks

DATASETS = "/api/v1/datasets"
CSV = "size,color,label\n" + "".join(
    f"{i},{'red' if i % 3 else 'blue'},{'yes' if i % 2 else 'no'}\n" for i in range(40)
)
CONFIG = {
    "task": "classification",
    "target": "label",
    "features": [{"kind": "numeric", "name": "size"}, {"kind": "categorical", "name": "color"}],
}


@pytest.fixture
def headers(register):
    return register()


@pytest.fixture
def project_id(client, headers):
    return client.post("/api/v1/projects", headers=headers, json={"name": "P"}).json()["id"]


@pytest.fixture
def upload(client, headers, project_id):
    def _upload(content=CSV, filename="data.csv", headers=headers):
        return client.post(
            DATASETS,
            headers=headers,
            data={"project_id": project_id},
            files={"file": (filename, content)},
        )

    return _upload


@pytest.fixture
def dataset_url(upload):
    return f"{DATASETS}/{upload().json()['id']}"


def stored_keys(prefix="projects/"):
    if folder := get_settings().data_dir:
        return [str(path) for path in (folder / "files" / prefix).rglob("*") if path.is_file()]
    listing = storage._client().list_objects_v2(Bucket=get_settings().s3_bucket, Prefix=prefix)
    return [item["Key"] for item in listing.get("Contents", [])]


def test_upload_is_analysed(client, headers, project_id, upload):
    response = upload(filename="Мои данные.csv")
    assert response.status_code == 202
    listed = client.get(DATASETS, headers=headers, params={"project_id": project_id}).json()
    assert [item["name"] for item in listed] == ["Мои данные"]
    version = listed[0]["version"]
    assert (version["status"], version["row_count"], version["column_count"]) == ("ready", 40, 3)

    content = client.get(f"{DATASETS}/{listed[0]['id']}/preview", headers=headers).json()
    assert content["preview"]["rows"][0] == [0, "blue", "no"]
    assert content["profile"]["rows"] == 40


@pytest.mark.parametrize(
    ("filename", "content"),
    [
        ("run.exe", "x"),
        ("noextension", "x"),
        ("a.csv", ""),
        ("a.xlsx", "a,b"),
        ("a.csv", "PK\x03\x04"),
    ],
)
def test_unsupported_files_are_refused(upload, filename, content):
    assert upload(content, filename).status_code == 415


def test_large_file_is_refused(upload, monkeypatch):
    monkeypatch.setattr(get_settings(), "max_upload_mb", 0)
    assert upload().status_code == 413


def test_unreadable_file_fails_with_a_reason(client, headers, upload):
    url = f"{DATASETS}/{upload('{broken', 'a.json').json()['id']}"
    version = client.get(url, headers=headers).json()["version"]
    assert version["status"] == "failed"
    assert "JSON" in version["error"]
    assert client.get(f"{url}/preview", headers=headers).status_code == 409


def test_preparation(client, headers, dataset_url):
    url = f"{dataset_url}/preparations"
    assert client.post(f"{dataset_url}/validate", headers=headers, json=CONFIG).json() == {
        "issues": []
    }
    assert client.post(url, headers=headers, json=CONFIG).status_code == 202
    [preparation] = client.get(url, headers=headers).json()
    assert preparation["status"] == "ready"
    assert preparation["report"]["splits"]["train"] == {"rows": 28, "classes": [14, 14]}

    with Session(get_engine()) as session:
        saved = session.scalars(select(PreprocessingConfig)).one()
        assert saved.transform["target"]["classes"] == ["no", "yes"]
        with np.load(io.BytesIO(storage.load(saved.storage_key))) as arrays:
            assert arrays["X_train"].shape == (28, 3)
            assert arrays["y_test"].shape == (6,)


def test_invalid_preparation_is_refused(client, headers, dataset_url):
    body = {**CONFIG, "target": "nope"}
    issues = client.post(f"{dataset_url}/validate", headers=headers, json=body).json()["issues"]
    assert issues[0]["severity"] == "error"
    response = client.post(f"{dataset_url}/preparations", headers=headers, json=body)
    assert response.status_code == 409
    assert client.get(f"{dataset_url}/preparations", headers=headers).json() == []


def test_preparation_failure_is_reported(client, headers, upload):
    dataset = upload("size,color,label\n1,a,x\n2,b,y\n").json()
    url = f"{DATASETS}/{dataset['id']}/preparations"
    client.post(url, headers=headers, json=CONFIG)
    [preparation] = client.get(url, headers=headers).json()
    assert preparation["status"] == "failed"
    assert "не хватило строк" in preparation["error"]


def test_split_shares_must_add_up(client, headers, dataset_url):
    body = {**CONFIG, "split": {"train": 70, "validation": 20, "test": 20}}
    response = client.post(f"{dataset_url}/validate", headers=headers, json=body)
    assert response.status_code == 422


def test_strangers_have_no_access(client, headers, project_id, upload, dataset_url, register):
    stranger = register("stranger@example.com")
    listed = client.get(DATASETS, headers=stranger, params={"project_id": project_id})
    assert listed.json() == []
    assert upload(headers=stranger).status_code == 404
    for method, path, body in [
        ("GET", "", None),
        ("DELETE", "", None),
        ("GET", "/preview", None),
        ("GET", "/preparations", None),
        ("POST", "/preparations", CONFIG),
        ("POST", "/validate", CONFIG),
    ]:
        response = client.request(method, dataset_url + path, headers=stranger, json=body)
        assert response.status_code == 404, (method, path)
    assert client.get(dataset_url, headers=headers).status_code == 200


def test_deleting_removes_files(client, headers, project_id, dataset_url, upload):
    prefix = f"projects/{project_id}/"
    client.post(f"{dataset_url}/preparations", headers=headers, json=CONFIG)
    upload()
    assert len(stored_keys(prefix)) == 3
    assert client.delete(dataset_url, headers=headers).status_code == 204
    assert client.get(dataset_url, headers=headers).status_code == 404
    assert len(stored_keys(prefix)) == 1
    assert client.delete(f"/api/v1/projects/{project_id}", headers=headers).status_code == 204
    assert stored_keys(prefix) == []


def test_damaged_file_is_noticed(client, headers, dataset_url):
    with Session(get_engine()) as session:
        key = session.scalars(select(DatasetVersion.storage_key)).one()
    storage.save(key, io.BytesIO(b"other"))
    client.post(f"{dataset_url}/preparations", headers=headers, json=CONFIG)
    [preparation] = client.get(f"{dataset_url}/preparations", headers=headers).json()
    assert "повреждён" in preparation["error"]


def test_dataset_deleted_during_processing(client, upload, monkeypatch):
    analyse = service.analyse

    def delete_then_analyse(session, version):
        with get_engine().begin() as connection:
            connection.execute(text("DELETE FROM datasets"))
        analyse(session, version)

    monkeypatch.setattr(service, "analyse", delete_then_analyse)
    assert upload().status_code == 202


def test_lost_process_marks_the_job_as_failed(client, headers, upload, monkeypatch):
    monkeypatch.setattr(service, "analyse", lambda session, version: None)
    url = f"{DATASETS}/{upload().json()['id']}"
    with Session(get_engine()) as session:
        version_id = session.scalars(select(DatasetVersion.id)).one()
    tasks._on_lost_process(sender=tasks.analyse_dataset, args=[str(version_id)])
    assert client.get(url, headers=headers).json()["version"]["status"] == "failed"


def test_task_for_a_missing_row_is_ignored(database):
    tasks.analyse_dataset(str(uuid.uuid4()))
