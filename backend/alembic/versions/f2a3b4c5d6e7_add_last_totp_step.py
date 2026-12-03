"""add users.last_totp_step

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-12-02 00:00:00.000000

Records the newest TOTP time step accepted for each user, so a code that was
seen (shoulder-surfed or phished) can't be replayed within its 90 s window.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'f2a3b4c5d6e7'
down_revision: Union[str, None] = 'e1f2a3b4c5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("last_totp_step", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "last_totp_step")
