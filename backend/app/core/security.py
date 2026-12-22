"""Password hashing and JWT handling."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import get_settings

ALGORITHM = "HS256"
TokenType = Literal["access", "refresh"]

_hasher = PasswordHasher()  # Argon2id
# Checked when the account does not exist, so response time does not reveal that.
_DUMMY_HASH = _hasher.hash(uuid.uuid4().hex)


class InvalidTokenError(Exception):
    pass


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None


def _encode(user_id: uuid.UUID, token_type: TokenType, expires_at: datetime, jti: uuid.UUID) -> str:
    payload = {"sub": str(user_id), "type": token_type, "exp": expires_at, "jti": str(jti)}
    return jwt.encode(payload, get_settings().jwt_secret.get_secret_value(), algorithm=ALGORITHM)


def create_access_token(user_id: uuid.UUID) -> str:
    expires_at = datetime.now(UTC) + timedelta(minutes=get_settings().access_token_minutes)
    return _encode(user_id, "access", expires_at, uuid.uuid4())


def create_refresh_token(user_id: uuid.UUID, jti: uuid.UUID, expires_at: datetime) -> str:
    return _encode(user_id, "refresh", expires_at, jti)


def decode_token(token: str, expected_type: TokenType) -> tuple[uuid.UUID, uuid.UUID]:
    """Return (user id, token id) or raise InvalidTokenError."""
    try:
        payload = jwt.decode(
            token,
            get_settings().jwt_secret.get_secret_value(),
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp", "jti"]},
        )
        if payload.get("type") != expected_type:
            raise InvalidTokenError
        return uuid.UUID(payload["sub"]), uuid.UUID(payload["jti"])
    except (jwt.PyJWTError, ValueError) as error:
        raise InvalidTokenError from error
