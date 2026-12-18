from alembic import op
import sqlalchemy as sa

revision = "0048"
down_revision = "0047"
branch_labels = None
depends_on = None


def upgrade():
    if sa.inspect(op.get_bind()).has_table("confluence_sync_runs"):
        return
    op.create_table(
        "confluence_sync_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("scope", sa.String(), nullable=False),
        sa.Column("active_scope", sa.String(), unique=True),
        sa.Column("trigger", sa.String(), nullable=False),
        sa.Column("retry_of", sa.Integer()),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime()),
        sa.Column("next_run_at", sa.DateTime()),
        sa.Column("retry_after", sa.DateTime()),
        sa.Column("counts", sa.JSON()),
        sa.Column("error", sa.String()),
    )
    op.create_index("ix_confluence_scope_run", "confluence_sync_runs", ["scope", "id"])


def downgrade():
    raise RuntimeError("Forward-only migration: restore a verified backup or apply a forward fix.")
