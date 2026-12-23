"""What is different in the desktop application. Run with TEST_LOCAL=1."""

import threading
import time

import pytest
from conftest import FAST, RUNS
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_engine
from app.models import Project, User
from app.workers.celery_app import celery_app

only_local = pytest.mark.skipif(not get_settings().data_dir, reason="only for TEST_LOCAL=1")


def test_server_needs_its_secrets(monkeypatch):
    for name in ("DATA_DIR", "POSTGRES_PASSWORD", "S3_ACCESS_KEY", "S3_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(ValidationError, match="POSTGRES_PASSWORD, S3_ACCESS_KEY, S3_SECRET_KEY"):
        Settings(_env_file=None)


@pytest.fixture
def in_threads():
    yield lambda: celery_app.conf.update(task_always_eager=False)
    celery_app.conf.update(task_always_eager=True)


@only_local
def test_training_in_a_thread(client, headers, model, launch, in_threads):
    network = model()
    in_threads()
    runs = [launch(network, config={**FAST, "epochs": 50}).json()["id"] for _ in range(2)]
    deadline = time.monotonic() + 30
    for run_id in runs:
        while (run := client.get(f"{RUNS}/{run_id}", headers=headers).json())[
            "status"
        ] != "completed":
            assert run["status"] in {"queued", "running"}, run
            assert time.monotonic() < deadline, run
            time.sleep(0.05)
        assert run["epochs_done"] == 50


@only_local
def test_time_has_a_zone_and_parts_of_a_second(client, headers):
    created = client.post("/api/v1/projects", headers=headers, json={"name": "P"}).json()
    assert created["created_at"].endswith("Z")
    with Session(get_engine()) as session:
        user = session.scalars(select(User)).one()
        assert user.created_at.tzinfo is not None
        times = [user.created_at, session.scalars(select(Project.created_at)).one()]
        assert any(moment.microsecond for moment in times)


@only_local
def test_locking_read_makes_other_writers_wait(client, headers):
    project = client.post("/api/v1/projects", headers=headers, json={"name": "P"}).json()
    renamed = threading.Event()

    def rename():
        url = f"/api/v1/projects/{project['id']}"
        assert client.patch(url, headers=headers, json={"name": "Q"}).status_code == 200
        renamed.set()

    with Session(get_engine()) as session:
        row = session.scalars(select(Project).with_for_update()).one()
        thread = threading.Thread(target=rename)
        thread.start()
        assert not renamed.wait(0.3)
        # Reading still works.
        assert client.get("/api/v1/projects", headers=headers).json()[0]["name"] == "P"
        row.description = "D"
        session.commit()
    assert renamed.wait(10)
    thread.join()
    changed = client.get("/api/v1/projects", headers=headers).json()[0]
    assert (changed["name"], changed["description"]) == ("Q", "D")
