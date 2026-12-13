"""Remove redundant directory account constraints and lookup indexes."""
from alembic import op
import sqlalchemy as sa

revision = "0046"
down_revision = "0045"
branch_labels = None
depends_on = None

TABLE = "directory_person_local_accounts"
PERSON_UNIQUE = "uix_directory_person_local_person"
USER_INDEX = "ix_directory_person_local_accounts_user_id"


def upgrade():
    inspector = sa.inspect(op.get_bind())
    primary = inspector.get_pk_constraint(TABLE)
    unique = {
        item["name"]: item["column_names"]
        for item in inspector.get_unique_constraints(TABLE)
    }
    if primary["constrained_columns"] != ["person_id"] or ["user_id"] not in unique.values():
        raise RuntimeError("Directory account keys are incompatible with one-to-one membership")
    indexes = {item["name"]: item for item in inspector.get_indexes(TABLE)}
    with op.batch_alter_table(TABLE) as batch:
        if unique.get(PERSON_UNIQUE) == ["person_id"]:
            batch.drop_constraint(PERSON_UNIQUE, type_="unique")
        if USER_INDEX in indexes:
            index = indexes[USER_INDEX]
            if index["column_names"] != ["user_id"] or index["unique"]:
                raise RuntimeError("Unexpected directory account lookup index definition")
            batch.drop_index(USER_INDEX)


def downgrade():
    raise RuntimeError("Forward-only migration: restore a verified backup or apply a forward fix.")
