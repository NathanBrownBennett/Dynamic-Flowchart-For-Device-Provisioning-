"""Apply versioned hosted database migrations without exposing credentials."""

from __future__ import annotations

import os
from pathlib import Path

from alembic import command
from alembic.config import Config


ROOT = Path(__file__).resolve().parents[1]


def normalise_database_url(database_url: str) -> str:
    """Use the pinned psycopg SQLAlchemy dialect for every PostgreSQL URL."""
    if database_url.startswith('postgres://'):
        return 'postgresql+psycopg://' + database_url[len('postgres://'):]
    if database_url.startswith('postgresql://'):
        return 'postgresql+psycopg://' + database_url[len('postgresql://'):]
    return database_url


def build_alembic_config(database_url: str) -> Config:
    config = Config(str(ROOT / 'alembic.ini'))
    config.set_main_option('script_location', 'migrations')
    config.set_main_option('sqlalchemy.url', normalise_database_url(database_url).replace('%', '%%'))
    return config


def main() -> int:
    database_url = os.environ.get('DATABASE_URL', '').strip()
    if not database_url.startswith(('postgres://', 'postgresql://', 'postgresql+psycopg://')):
        raise SystemExit('DATABASE_URL must be a PostgreSQL URL; no migration was run')
    command.upgrade(build_alembic_config(database_url), 'head')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
