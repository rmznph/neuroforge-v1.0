import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.core import security
from app.db.session import get_engine

AUTH = "/api/v1/auth"
ME = "/api/v1/users/me"
CREDENTIALS = {"email": "ada@example.com", "password": "correct horse"}


def test_register_returns_user_and_hides_secrets(client):
    response = client.post(f"{AUTH}/register", json={**CREDENTIALS, "name": " Ada "})
    assert response.status_code == 201
    assert response.json()["user"]["name"] == "Ada"
    assert "password" not in response.text
    assert client.cookies["refresh_token"] not in response.text
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie


def test_password_is_stored_as_argon2id(client, register):
    register()
    with get_engine().connect() as connection:
        stored = connection.scalar(text("SELECT password_hash FROM users"))
    assert stored.startswith("$argon2id$")


def test_email_is_unique_regardless_of_case(client, register):
    register("ada@example.com")
    body = {"email": "ADA@Example.com", "name": "Other", "password": "another password"}
    assert client.post(f"{AUTH}/register", json=body).status_code == 409


@pytest.mark.parametrize(
    "change", [{"email": "nope"}, {"password": "short"}, {"name": "   "}, {"password": "x" * 129}]
)
def test_register_rejects_invalid_input(client, change):
    body = {**CREDENTIALS, "name": "Ada", **change}
    assert client.post(f"{AUTH}/register", json=body).status_code == 422


def test_login(client, register):
    register()
    response = client.post(f"{AUTH}/login", json={**CREDENTIALS, "email": "Ada@example.com"})
    assert response.status_code == 200
    headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert client.get(ME, headers=headers).json()["email"] == "ada@example.com"


def test_login_failure_does_not_reveal_whether_account_exists(client, register):
    register()
    wrong_password = client.post(f"{AUTH}/login", json={**CREDENTIALS, "password": "wrong"})
    unknown_email = client.post(f"{AUTH}/login", json={**CREDENTIALS, "email": "no@example.com"})
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


def test_refresh_rotates_token(client, register):
    register()
    old_token = client.cookies["refresh_token"]
    assert client.post(f"{AUTH}/refresh").status_code == 200
    assert client.cookies["refresh_token"] != old_token

    client.cookies.clear()
    client.cookies.set("refresh_token", old_token)
    assert client.post(f"{AUTH}/refresh").status_code == 401


def test_refresh_without_cookie(client):
    assert client.post(f"{AUTH}/refresh").status_code == 401


def test_logout_revokes_refresh_token(client, register):
    register()
    token = client.cookies["refresh_token"]
    assert client.post(f"{AUTH}/logout").status_code == 204
    assert "refresh_token" not in client.cookies

    client.cookies.set("refresh_token", token)
    assert client.post(f"{AUTH}/refresh").status_code == 401


def test_access_and_refresh_tokens_are_not_interchangeable(client, register):
    access_token = register()["Authorization"].removeprefix("Bearer ")
    refresh_token = client.cookies["refresh_token"]
    headers = {"Authorization": f"Bearer {refresh_token}"}
    assert client.get(ME, headers=headers).status_code == 401

    client.cookies.clear()
    client.cookies.set("refresh_token", access_token)
    assert client.post(f"{AUTH}/refresh").status_code == 401


def test_expired_token_is_rejected():
    expired = datetime.now(UTC) - timedelta(seconds=1)
    token = security.create_refresh_token(uuid.uuid4(), uuid.uuid4(), expired)
    with pytest.raises(security.InvalidTokenError):
        security.decode_token(token, "refresh")


def test_update_profile(client, register):
    headers = register()
    assert client.patch(ME, headers=headers, json={"name": "Lovelace"}).status_code == 200
    assert client.get(ME, headers=headers).json()["name"] == "Lovelace"
