"""Registration, login and refresh token rotation."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import security
from app.core.config import get_settings
from app.models import RefreshToken, User, Workspace
from app.repositories import users


class EmailTakenError(Exception):
    pass


class InvalidCredentialsError(Exception):
    pass


@dataclass(frozen=True)
class AuthSession:
    user: User
    access_token: str
    refresh_token: str


def _open_session(session: Session, user: User) -> AuthSession:
    expires_at = datetime.now(UTC) + timedelta(days=get_settings().refresh_token_days)
    token = RefreshToken(id=uuid.uuid4(), user_id=user.id, expires_at=expires_at)
    session.add(token)
    session.commit()
    return AuthSession(
        user=user,
        access_token=security.create_access_token(user.id),
        refresh_token=security.create_refresh_token(user.id, token.id, expires_at),
    )


def register(session: Session, email: str, name: str, password: str) -> AuthSession:
    user = User(email=email, name=name, password_hash=security.hash_password(password))
    session.add(user)
    try:
        session.flush()
    except IntegrityError as error:
        session.rollback()
        raise EmailTakenError from error
    session.add(Workspace(owner_id=user.id, name=name))
    return _open_session(session, user)


def login(session: Session, email: str, password: str) -> AuthSession:
    user = users.get_by_email(session, email)
    valid = security.verify_password(password, user.password_hash if user else None)
    if user is None or not valid:
        raise InvalidCredentialsError
    users.delete_expired_refresh_tokens(session, user.id)
    return _open_session(session, user)


def refresh(session: Session, refresh_token: str) -> AuthSession:
    """Exchange a refresh token for a new session. The old token stops working."""
    try:
        _, token_id = security.decode_token(refresh_token, "refresh")
    except security.InvalidTokenError as error:
        raise InvalidCredentialsError from error
    user_id = users.take_refresh_token(session, token_id)
    user = session.get(User, user_id) if user_id else None
    if user is None:
        raise InvalidCredentialsError
    return _open_session(session, user)


def logout(session: Session, refresh_token: str) -> None:
    try:
        _, token_id = security.decode_token(refresh_token, "refresh")
    except security.InvalidTokenError:
        return
    users.take_refresh_token(session, token_id)
    session.commit()
