"""persist search evaluation snapshots independently of live sessions

Revision ID: 3a6f9c2d8b41
Revises: 7c91d2a4b6e8
"""
from alembic import op
import sqlalchemy as sa

revision = "3a6f9c2d8b41"
down_revision = "7c91d2a4b6e8"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "evaluation_records",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("query_filename", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.UniqueConstraint("user_id", "session_id", name="uq_evaluation_user_session"),
    )
    op.create_index("ix_evaluation_records_user_id", "evaluation_records", ["user_id"])
    op.create_index("ix_evaluation_records_session_id", "evaluation_records", ["session_id"])


def downgrade():
    op.drop_index("ix_evaluation_records_session_id", table_name="evaluation_records")
    op.drop_index("ix_evaluation_records_user_id", table_name="evaluation_records")
    op.drop_table("evaluation_records")
