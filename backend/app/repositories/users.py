import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import RefreshToken, User


def get_by_email(session: Session, email: str) -> User | None:
    return session.scalar(select(User).where(User.email == email))


def take_refresh_token(session: Session, token_id: uuid.UUID) -> uuid.UUID | None:
    """Delete a refresh token and return its user id, or None if it is not active.

    One DELETE does both, so a token cannot be used twice by parallel requests.
    """
    return session.scalar(
        delete(RefreshToken)
        .where(RefreshToken.id == token_id, RefreshToken.expires_at > datetime.now(UTC))
        .returning(RefreshToken.user_id)
    )


def delete_expired_refresh_tokens(session: Session, user_id: uuid.UUID) -> None:
    session.execute(
        delete(RefreshToken).where(
            RefreshToken.user_id == user_id, RefreshToken.expires_at <= datetime.now(UTC)
        )
    )
