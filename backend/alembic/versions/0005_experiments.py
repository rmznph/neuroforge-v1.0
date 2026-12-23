"""experiments

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "training_runs", sa.Column("name", sa.String(length=100), server_default="", nullable=False)
    )
    op.add_column("training_runs", sa.Column("note", sa.Text(), server_default="", nullable=False))
    op.add_column(
        "training_runs",
        sa.Column(
            "metrics", postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True
        ),
    )


def downgrade() -> None:
    op.drop_column("training_runs", "metrics")
    op.drop_column("training_runs", "note")
    op.drop_column("training_runs", "name")
