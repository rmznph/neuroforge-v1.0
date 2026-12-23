"""Tests use a real PostgreSQL and S3 storage, with a separate database and bucket.

With TEST_LOCAL=1 they check the desktop application instead: SQLite and a temporary folder.

Connection settings come from the environment or .env. Background tasks run in-process.
"""

import os
import tempfile
from pathlib import Path

os.environ.setdefault("JWT_SECRET", "test-secret-that-is-long-enough-for-hs256")
os.environ["COOKIE_SECURE"] = "false"
os.environ["POSTGRES_DB"] = "neuroforge_test"
os.environ["S3_BUCKET"] = "neuroforge-test"
if os.environ.get("TEST_LOCAL"):
    os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="neuroforge-test-")

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.core.config import get_settings
from app.db.base import Base
from app.db.session import get_engine
from app.main import app
from app.workers.celery_app import celery_app

celery_app.conf.task_always_eager = True
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


@pytest.fixture(scope="session")
def alembic_config():
    return Config(ALEMBIC_INI)


@pytest.fixture(scope="session")
def database(alembic_config):
    if not get_settings().data_dir:
        admin = create_engine(
            get_settings().database_url.set(database="postgres"), isolation_level="AUTOCOMMIT"
        )
        with admin.connect() as connection:
            connection.execute(text("DROP DATABASE IF EXISTS neuroforge_test WITH (FORCE)"))
            connection.execute(text("CREATE DATABASE neuroforge_test"))
        admin.dispose()
    command.upgrade(alembic_config, "head")
    yield
    get_engine().dispose()


@pytest.fixture
def client(database):
    with get_engine().begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def register(client):
    """Register a user and return the headers that authenticate them."""

    def _register(email="ada@example.com"):
        response = client.post(
            "/api/v1/auth/register",
            json={"email": email, "name": "Ada", "password": "correct horse"},
        )
        assert response.status_code == 201, response.text
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return _register


RUNS = "/api/v1/training-runs"
# The class is defined by the sign of x, the price is a large number.
CSV = "x,noise,label,price\n" + "".join(
    f"{i - 60},{i * 7 % 13},{'yes' if i > 60 else 'no'},{1000000 + i * 5000}\n" for i in range(120)
)
FAST = {"epochs": 5, "optimizer": {"type": "adam", "learning_rate": 0.01}}


@pytest.fixture
def headers(register):
    return register()


@pytest.fixture
def model(client, headers):
    """A model with a starter network for prepared data."""

    def _model(target="label", task="classification", name="Net"):
        project = client.post("/api/v1/projects", headers=headers, json={"name": "P"}).json()
        dataset = client.post(
            "/api/v1/datasets",
            headers=headers,
            data={"project_id": project["id"]},
            files={"file": ("signs.csv", CSV)},
        ).json()
        preparation = client.post(
            f"/api/v1/datasets/{dataset['id']}/preparations",
            headers=headers,
            json={
                "task": task,
                "target": target,
                "features": [{"kind": "numeric", "name": name} for name in ("x", "noise")],
            },
        ).json()
        body = {"project_id": project["id"], "name": name, "preparation_id": preparation["id"]}
        created = client.post("/api/v1/models", headers=headers, json=body).json()
        return {**created, "dataset_id": dataset["id"]}

    return _model


@pytest.fixture
def launch(client, headers):
    def _launch(model, **changes):
        body = {
            "model_id": model["id"],
            "version_number": 1,
            "engine": "numpy",
            "config": FAST,
            **changes,
        }
        return client.post(RUNS, headers=headers, json=body)

    return _launch
