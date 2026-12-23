"""Shows that the process or the thread that trains a network is alive."""

import threading
import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_engine

# The desktop application is one process, so it does not need locks in the database.
_held: set[uuid.UUID] = set()
_released = threading.Condition()


def _key(run_id: uuid.UUID) -> int:
    return run_id.int % 2**63


@contextmanager
def hold(run_id: uuid.UUID) -> Iterator[None]:
    """Hold the lock of a run. It disappears together with the process."""
    if get_settings().data_dir:
        with _released:
            _released.wait_for(lambda: run_id not in _held)
            _held.add(run_id)
        try:
            yield
        finally:
            with _released:
                _held.discard(run_id)
                _released.notify_all()
        return

    connection = get_engine().connect().execution_options(isolation_level="AUTOCOMMIT")
    try:
        connection.execute(select(func.pg_advisory_lock(_key(run_id))))
        yield
    finally:
        # Closing the connection for real, instead of returning it to the pool, frees the lock.
        connection.invalidate()
        connection.close()


def is_free(session: Session, run_id: uuid.UUID) -> bool:
    if get_settings().data_dir:
        return run_id not in _held
    return bool(session.scalar(select(func.pg_try_advisory_xact_lock(_key(run_id)))))
