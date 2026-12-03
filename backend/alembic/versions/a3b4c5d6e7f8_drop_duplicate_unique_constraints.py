"""drop duplicate unique constraints on roles, permissions and refresh_tokens

Revision ID: a3b4c5d6e7f8
Revises: f2a3b4c5d6e7
Create Date: 2026-12-02 00:00:00.000000

Each of these columns had two unique indexes: the constraint from the original
table migration and the ix_* unique index the models declare. The ix_* index
keeps the uniqueness (and serves ON CONFLICT), so the models and the database
match and `alembic check` passes.
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'a3b4c5d6e7f8'
down_revision: Union[str, None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DUPLICATES = [
    ("roles", "roles_name_key", "name"),
    ("permissions", "permissions_name_key", "name"),
    ("refresh_tokens", "refresh_tokens_token_hash_key", "token_hash"),
]


def upgrade() -> None:
    for table, constraint, _ in DUPLICATES:
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT IF EXISTS {constraint}")


def downgrade() -> None:
    for table, constraint, column in DUPLICATES:
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {constraint} UNIQUE ({column})")
