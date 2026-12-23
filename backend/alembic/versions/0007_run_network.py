"""pictures of the network in training runs

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name in ("network", "frames"):
        column = sa.Column(name, postgresql.JSONB(none_as_null=True, astext_type=sa.Text()))
        op.add_column("training_runs", column)


def downgrade() -> None:
    op.drop_column("training_runs", "frames")
    op.drop_column("training_runs", "network")
