"""Small DB-API compatibility boundary for SQLite and hosted PostgreSQL.

The application still uses tuple-shaped rows and parameterised SQL. Keeping
that contract here makes the migration incremental while SQLAlchemy owns
connection creation and pooling for both local and hosted environments.
"""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import re
import sqlite3
from typing import Any, Mapping

from sqlalchemy import create_engine


class DatabaseConfigurationError(RuntimeError):
    """Raised when the selected database backend cannot be configured safely."""


class DatabaseError(RuntimeError):
    """Backend-neutral database failure raised to the Flask application."""


try:
    import psycopg as _psycopg
    _DBAPI_ERRORS = (sqlite3.Error, _psycopg.Error)
except ImportError:
    _DBAPI_ERRORS = (sqlite3.Error,)


def _normalise_postgres_url(url: str) -> str:
    if url.startswith('postgres://'):
        return 'postgresql+psycopg://' + url[len('postgres://'):]
    if url.startswith('postgresql://'):
        return 'postgresql+psycopg://' + url[len('postgresql://'):]
    return url


@dataclass(frozen=True)
class DatabaseSettings:
    """Resolved database settings with no secret values logged or exposed."""

    backend: str
    url: str
    database_path: str | None = None

    @classmethod
    def from_environment(cls, environment: Mapping[str, str] | None = None) -> 'DatabaseSettings':
        environment = environment or os.environ
        raw_backend = environment.get('DATABASE_BACKEND', '').strip().lower()
        raw_url = environment.get('DATABASE_URL', '').strip()
        if raw_backend not in {'', 'sqlite', 'postgres'}:
            raise DatabaseConfigurationError(
                'DATABASE_BACKEND must be either sqlite or postgres'
            )

        backend = raw_backend or ('postgres' if raw_url else 'sqlite')
        if backend == 'postgres':
            if not raw_url:
                raise DatabaseConfigurationError(
                    'DATABASE_URL is required when DATABASE_BACKEND=postgres'
                )
            url = _normalise_postgres_url(raw_url)
            if not url.startswith('postgresql+psycopg://'):
                raise DatabaseConfigurationError(
                    'DATABASE_URL must use PostgreSQL or the Supabase psycopg pooler'
                )
            return cls(backend='postgres', url=url)

        path = environment.get('DATABASE_PATH', '').strip()
        if not path:
            path = str(Path(__file__).resolve().parents[1] / 'devices.db')
        return cls(backend='sqlite', url=f'sqlite:///{Path(path).resolve()}', database_path=path)


_QMARK_TOKEN = re.compile(r"'(?:''|[^'])*'|\"(?:\"\"|[^\"])*\"|\?")


def adapt_query(query: str, backend: str) -> str:
    """Translate qmark parameters for psycopg without touching SQL literals."""
    if backend != 'postgres' or '?' not in query:
        return query

    def replace(match: re.Match[str]) -> str:
        token = match.group(0)
        return '%s' if token == '?' else token

    return _QMARK_TOKEN.sub(replace, query)


class _CursorAdapter:
    def __init__(self, cursor: Any, backend: str):
        self._cursor = cursor
        self._backend = backend

    def execute(self, query: str, params: Any = ()) -> '_CursorAdapter':
        try:
            self._cursor.execute(adapt_query(query, self._backend), params)
        except _DBAPI_ERRORS as exc:
            raise DatabaseError('database query failed') from exc
        return self

    def executemany(self, query: str, params: Any) -> '_CursorAdapter':
        try:
            self._cursor.executemany(adapt_query(query, self._backend), params)
        except _DBAPI_ERRORS as exc:
            raise DatabaseError('database batch query failed') from exc
        return self

    def fetchone(self):
        return self._cursor.fetchone()

    def fetchall(self):
        return self._cursor.fetchall()

    @property
    def lastrowid(self):
        if self._backend == 'sqlite':
            return self._cursor.lastrowid
        id_cursor = self._cursor.connection.cursor()
        try:
            id_cursor.execute('SELECT LASTVAL()')
            row = id_cursor.fetchone()
            return row[0] if row else None
        finally:
            id_cursor.close()


class _ConnectionAdapter:
    def __init__(self, connection: Any, backend: str):
        self._connection = connection
        self._backend = backend

    def cursor(self) -> _CursorAdapter:
        return _CursorAdapter(self._connection.cursor(), self._backend)

    @property
    def backend(self) -> str:
        return self._backend

    def execute(self, query: str, params: Any = ()) -> _CursorAdapter:
        return self.cursor().execute(query, params)

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()

    def close(self) -> None:
        self._connection.close()


_ENGINE = None
_SETTINGS: DatabaseSettings | None = None


def get_database_settings(environment: Mapping[str, str] | None = None) -> DatabaseSettings:
    global _SETTINGS
    settings = DatabaseSettings.from_environment(environment)
    if _SETTINGS is None or _SETTINGS != settings:
        dispose_engine()
        _SETTINGS = settings
    return _SETTINGS


def _create_engine(settings: DatabaseSettings):
    if settings.backend == 'sqlite':
        return create_engine(
            settings.url,
            future=True,
            connect_args={'check_same_thread': False},
        )
    try:
        import psycopg  # noqa: F401  # produces a clear configuration error if absent
    except ImportError as exc:
        raise DatabaseConfigurationError(
            'PostgreSQL is configured but psycopg is not installed; install requirements-hosting.txt'
        ) from exc
    return create_engine(
        settings.url,
        future=True,
        pool_pre_ping=True,
        pool_size=2,
        max_overflow=0,
        connect_args={'prepare_threshold': None},
    )


def connect_database(settings: DatabaseSettings | None = None) -> _ConnectionAdapter:
    """Return the app's tuple-row DB-API connection."""
    global _ENGINE, _SETTINGS
    settings = settings or get_database_settings()
    if _SETTINGS != settings:
        dispose_engine()
        _SETTINGS = settings
    if _ENGINE is None:
        _ENGINE = _create_engine(settings)
    return _ConnectionAdapter(_ENGINE.raw_connection(), settings.backend)


def dispose_engine() -> None:
    global _ENGINE, _SETTINGS
    if _ENGINE is not None:
        _ENGINE.dispose()
    _ENGINE = None
    _SETTINGS = None
