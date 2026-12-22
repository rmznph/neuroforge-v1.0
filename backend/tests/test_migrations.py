from alembic import command


def test_migrations_match_models(database, alembic_config):
    command.check(alembic_config)


def test_migrations_can_be_reverted(database, alembic_config):
    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
