"""What the desktop application needs so that the code written for PostgreSQL works in SQLite."""

import sqlite3

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import URL
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.functions import now


@compiles(JSONB, "sqlite")
def _json(element, compiler, **_) -> str:
    return "JSON"


@compiles(now, "sqlite")
def _now(element, compiler, **_) -> str:
    # CURRENT_TIMESTAMP has whole seconds only, too coarse to sort by. The zeros make it
    # as long as the values written by SQLAlchemy.
    return "(strftime('%Y-%m-%d %H:%M:%f', 'now') || '000')"


def _prepare(connection: sqlite3.Connection, _: object) -> None:
    connection.execute("PRAGMA foreign_keys = ON")
    # Reading does not wait for writing.
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA synchronous = NORMAL")


def _lock_for_update(connection, cursor, statement, parameters, context, executemany) -> None:
    """SQLite has no SELECT ... FOR UPDATE, so the whole database is locked for writing instead.

    Other SELECTs do not open a transaction (this is how the sqlite3 module works), so they
    always see committed data, like in PostgreSQL.
    """
    query = getattr(context.compiled, "statement", None)
    is_locking = getattr(query, "_for_update_arg", None) is not None
    if is_locking and not cursor.connection.in_transaction:
        cursor.execute("BEGIN IMMEDIATE")


def create_sqlite_engine(url: URL) -> Engine:
    engine = create_engine(url, connect_args={"timeout": 30})
    event.listen(engine, "connect", _prepare)
    event.listen(engine, "before_cursor_execute", _lock_for_update)
    return engine
