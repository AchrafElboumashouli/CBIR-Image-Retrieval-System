"""add single-use password reset token fields

Revision ID: 7c91d2a4b6e8
Revises: 0e49900a145b
"""
from alembic import op
import sqlalchemy as sa

revision = "7c91d2a4b6e8"
down_revision = "0e49900a145b"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("reset_token_hash", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("reset_token_expires_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index("ix_users_reset_token_hash", ["reset_token_hash"], unique=True)


def downgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_index("ix_users_reset_token_hash")
        batch_op.drop_column("reset_token_expires_at")
        batch_op.drop_column("reset_token_hash")
