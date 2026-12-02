"""allow users to delete saved evaluation history without backfill restoring it

Revision ID: 4b8d2f1a6c90
Revises: 3a6f9c2d8b41
"""
from alembic import op
import sqlalchemy as sa

revision = "4b8d2f1a6c90"
down_revision = "3a6f9c2d8b41"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("evaluation_records", sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.alter_column("evaluation_records", "is_deleted", server_default=None)


def downgrade():
    op.drop_column("evaluation_records", "is_deleted")
