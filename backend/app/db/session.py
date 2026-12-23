from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.sqlite import create_sqlite_engine


@lru_cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if url.get_backend_name() == "sqlite":
        return create_sqlite_engine(url)
    return create_engine(url, pool_pre_ping=True)


def get_session() -> Iterator[Session]:
    """Yield a session. Changes are saved only by an explicit commit."""
    with Session(get_engine(), expire_on_commit=False) as session:
        yield session
