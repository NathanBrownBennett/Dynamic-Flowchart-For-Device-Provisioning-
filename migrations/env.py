from logging.config import fileConfig
import os

from alembic import context
from sqlalchemy import create_engine, pool

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

database_url = os.environ.get('DATABASE_URL') or config.get_main_option('sqlalchemy.url')
if not database_url:
    raise RuntimeError('DATABASE_URL is required to run database migrations')
config.set_main_option('sqlalchemy.url', database_url.replace('%', '%%'))

target_metadata = None


def run_migrations_offline() -> None:
    context.configure(
        url=database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={'paramstyle': 'named'},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connect_args = {'prepare_threshold': None} if database_url.startswith('postgresql+psycopg') else {}
    connectable = create_engine(database_url, poolclass=pool.NullPool, connect_args=connect_args)
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
