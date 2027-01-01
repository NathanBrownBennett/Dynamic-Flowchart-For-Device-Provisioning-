import pytest


def test_database_url_selects_postgres_and_translates_qmark_parameters():
    from storage.database import DatabaseSettings, adapt_query

    settings = DatabaseSettings.from_environment({
        'DATABASE_URL': 'postgresql+psycopg://user:password@example.invalid/db',
    })

    assert settings.backend == 'postgres'
    assert settings.url.startswith('postgresql+psycopg://')
    assert adapt_query('SELECT * FROM devices WHERE id = ? AND name LIKE ?', settings.backend) == (
        'SELECT * FROM devices WHERE id = %s AND name LIKE %s'
    )


def test_sqlite_mode_resolves_a_local_database_url():
    from storage.database import DatabaseSettings

    settings = DatabaseSettings.from_environment({'DATABASE_BACKEND': 'sqlite'})

    assert settings.backend == 'sqlite'
    assert settings.url.startswith('sqlite:///')


def test_query_database_uses_the_shared_connection_boundary(monkeypatch):
    import app as app_module

    class FakeCursor:
        def execute(self, query, params):
            assert query == 'SELECT 7'
            assert params == []
            return self

        def fetchall(self):
            return [(7,)]

    class FakeConnection:
        def cursor(self):
            return FakeCursor()

        def close(self):
            pass

    monkeypatch.setattr(app_module, 'connect_database', lambda: FakeConnection())

    assert app_module.query_database('SELECT 7', []) == [(7,)]


def test_postgres_startup_requires_the_explicit_migration(monkeypatch):
    import app as app_module

    class FakeCursor:
        def execute(self, query, params=()):
            assert "to_regclass('public.device_catalogue_metadata')" in query
            return self

        def fetchone(self):
            return (None,)

    class FakeConnection:
        def execute(self, query, params=()):
            return FakeCursor().execute(query, params)

        def close(self):
            pass

    original = dict(app_module.app.config)
    try:
        app_module.app.config.update(DATABASE_BACKEND='postgres', DATABASE_URL='postgresql+psycopg://redacted@example.invalid/db')
        monkeypatch.setattr(app_module, 'connect_database', lambda: FakeConnection())
        with pytest.raises(app_module.DatabaseConfigurationError, match='migrate_database.py'):
            app_module.ensure_database_schema()
    finally:
        app_module.app.config.clear()
        app_module.app.config.update(original)


def test_migration_command_points_at_versioned_schema():
    from scripts.migrate_database import build_alembic_config

    config = build_alembic_config('postgresql+psycopg://redacted@example.invalid/db')

    assert config.get_main_option('script_location') == 'migrations'


def test_migration_command_normalises_postgres_url_for_psycopg():
    from scripts.migrate_database import build_alembic_config

    config = build_alembic_config('postgres://redacted@example.invalid/db')

    assert config.get_main_option('sqlalchemy.url').startswith('postgresql+psycopg://')


def test_render_blueprint_uses_native_python_and_secret_database_url():
    import yaml
    from pathlib import Path

    config = yaml.safe_load(Path('render.yaml').read_text())
    service = config['services'][0]
    env_vars = {item['key']: item for item in service['envVars']}

    assert service['runtime'] == 'python'
    assert 'gunicorn' in service['startCommand']
    assert service['autoDeploy'] is True
    assert env_vars['DATABASE_BACKEND']['value'] == 'postgres'
    assert env_vars['DATABASE_URL']['sync'] is False


def test_explicit_database_settings_reuse_the_same_sqlalchemy_engine(tmp_path):
    import storage.database as database

    settings = database.DatabaseSettings.from_environment({
        'DATABASE_BACKEND': 'sqlite',
        'DATABASE_PATH': str(tmp_path / 'engine.db'),
    })
    database.dispose_engine()
    first = database.connect_database(settings)
    first_engine = database._ENGINE
    first.close()
    second = database.connect_database(settings)
    second_engine = database._ENGINE
    second.close()
    database.dispose_engine()

    assert first_engine is second_engine


def test_quality_profiler_uses_information_schema_for_postgres():
    from integrations.quality import _table_exists

    class FakeResult:
        def fetchone(self):
            return (1,)

    class FakeConnection:
        backend = 'postgres'

        def execute(self, query, params):
            assert 'information_schema.tables' in query
            assert params == ('devices',)
            return FakeResult()

    assert _table_exists(FakeConnection(), 'devices') is True
