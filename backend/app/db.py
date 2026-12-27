"""Database engine and session. SQLite locally (tables created at start-up), PostgreSQL in production
(tables come from supabase/migrations)."""

from __future__ import annotations

import time
from collections.abc import Callable, Iterator
from functools import lru_cache
from typing import Any

from fastapi import Request
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.exc import DisconnectionError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings

PING_AFTER_IDLE_SECONDS = 30


class Base(DeclarativeBase):
    pass


def _make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        engine = create_engine(url, connect_args={"check_same_thread": False})

        @event.listens_for(engine, "connect")
        def _fk_on(dbapi_conn, _):  # SQLite ignores foreign keys unless asked
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

        return engine
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    # One Render worker on the Supabase session pooler, which allows 15 connections on the free plan.
    engine = create_engine(url, pool_size=5, max_overflow=5, pool_recycle=300, pool_use_lifo=True)
    _ping_only_when_idle(engine)
    return engine


def _ping_only_when_idle(engine: Engine) -> None:
    """pool_pre_ping costs a round trip on every request. A connection used seconds ago is almost
    certainly alive, so only one that has been idle for a while is checked."""

    @event.listens_for(engine, "checkin")
    def _used(dbapi_conn, record):
        record.info["last_used"] = time.monotonic()

    @event.listens_for(engine, "checkout")
    def _check(dbapi_conn, record, proxy):
        last = record.info.get("last_used")
        if last is None or time.monotonic() - last < PING_AFTER_IDLE_SECONDS:
            return
        try:
            alive = engine.dialect.do_ping(dbapi_conn)
        except engine.dialect.dbapi.Error:
            alive = False
        if not alive:
            raise DisconnectionError  # the pool replaces the connection and tries again


@lru_cache
def get_engine() -> Engine:
    return _make_engine(get_settings().database_url)


@lru_cache
def _sessionmaker() -> sessionmaker:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def SessionLocal() -> Session:  # noqa: N802
    return _sessionmaker()()


@lru_cache
def _read_engine() -> Engine:
    """The same pool without BEGIN and ROLLBACK, which cost two round trips around every read."""
    return get_engine().execution_options(isolation_level="AUTOCOMMIT")


def get_db(request: Request) -> Iterator[Session]:
    """GET requests read without a transaction and remember what they loaded (see once)."""
    if request.method == "GET" and not get_settings().is_sqlite:
        db = _sessionmaker()(bind=_read_engine(), info={"loaded": {}})
    elif request.method == "GET":
        db = _sessionmaker()(info={"loaded": {}})
    else:
        db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def once(db: Session, key: tuple, load: Callable[[], Any]) -> Any:
    """Run a query once per GET request, however many helpers need it. Requests that write always query."""
    loaded = db.info.get("loaded")
    if loaded is None:
        return load()
    if key not in loaded:
        loaded[key] = load()
    return loaded[key]


def init_db() -> None:
    """Create tables only on SQLite. PostgreSQL uses the migration."""
    if get_settings().is_sqlite:
        from . import models  # noqa: F401

        Base.metadata.create_all(get_engine())
        _add_missing_sqlite_columns()


def _add_missing_sqlite_columns() -> None:
    """A local SQLite file made before 002 lacks the new columns; add them so old demo data keeps working.
    PostgreSQL gets them from supabase/migrations/002_health_system.sql."""
    from sqlalchemy import inspect, text

    engine = get_engine()
    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {col.type.compile(engine.dialect)}'
                default = getattr(col.default, "arg", None)
                if isinstance(default, bool):
                    ddl += f" NOT NULL DEFAULT {int(default)}"
                elif isinstance(default, str):
                    ddl += " NOT NULL DEFAULT '" + default.replace("'", "''") + "'"
                conn.execute(text(ddl))


def reset_caches() -> None:
    get_engine.cache_clear()
    _read_engine.cache_clear()
    _sessionmaker.cache_clear()
