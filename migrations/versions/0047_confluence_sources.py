import hashlib
import re

from alembic import op
import sqlalchemy as sa

revision = "0047"
down_revision = "0046"
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    existing = {column["name"] for column in inspector.get_columns("kb_articles")}
    for name in ("confluence_scope", "confluence_page_id", "confluence_state"):
        if name not in existing:
            op.add_column("kb_articles", sa.Column(name, sa.String(), nullable=True))
    if "confluence_version" not in existing:
        op.add_column("kb_articles", sa.Column("confluence_version", sa.Integer(), nullable=True))
    if "ix_kb_articles_confluence_scope" not in {i["name"] for i in inspector.get_indexes("kb_articles")}:
        op.create_index("ix_kb_articles_confluence_scope", "kb_articles", ["confluence_scope"])

    rows = connection.execute(sa.text("""
        SELECT id, tags, content FROM kb_articles
        WHERE id LIKE 'kb-confluence-%' AND confluence_scope IS NULL
    """))
    for article_id, tags, content in rows:
        space = re.fullmatch(r"confluence,space-([0-9]+)", tags or "")
        match = re.search(
            r"\n\nSource: (https://([a-z0-9-]+\.atlassian\.net)/wiki/pages/viewpage\.action"
            r"\?pageId=([0-9]+)) \(version ([0-9]+)\)$", content or "",
        )
        if not space or not match:
            continue
        source, host, page, version = match.groups()
        digest = hashlib.sha256(f"{source}:{version}".encode()).hexdigest()
        if article_id == f"kb-confluence-{digest}":
            connection.execute(sa.text("""
                UPDATE kb_articles SET confluence_scope=:scope, confluence_page_id=:page,
                    confluence_version=:version, confluence_state='current' WHERE id=:id
            """), dict(scope=f"{host}/{space[1]}", page=page, version=int(version), id=article_id))


def downgrade():
    raise RuntimeError("Forward-only migration: restore a verified backup or apply a forward fix.")
