"""Tests use a real PostgreSQL and S3 storage, with a separate database and bucket.

Connection settings come from the environment or .env. Background tasks run in-process.
"""

import os
from pathlib import Path

os.environ.setdefault("JWT_SECRET", "test-secret-that-is-long-enough-for-hs256")
os.environ["COOKIE_SECURE"] = "false"
os.environ["POSTGRES_DB"] = "neuroforge_test"
os.environ["S3_BUCKET"] = "neuroforge-test"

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
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with get_engine().begin() as connection:
        connection.execute(text(f"TRUNCATE {tables} CASCADE"))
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
