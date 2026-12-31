"""add minimal-privilege keepalive role

Revision ID: b4c5d6e7f8a9
Revises: a3b4c5d6e7f8
Create Date: 2026-12-31 00:00:00.000000

The daily Vercel cron (frontend/api/keepalive.js) logs in as this role to run
SELECT 1, which stops Supabase pausing the free project. The role can connect
and nothing else: no grants on any schema, table, sequence or function.

It is created without a password, so nobody can log in until one is set by hand
(ALTER ROLE keepalive WITH PASSWORD ...). That keeps the secret out of git.
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'b4c5d6e7f8a9'
down_revision: Union[str, None] = 'a3b4c5d6e7f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Roles belong to the whole Postgres server, so one may already exist.
    op.execute("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keepalive') THEN
                CREATE ROLE keepalive WITH LOGIN
                    NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
                    CONNECTION LIMIT 2;
            END IF;
            EXECUTE format('GRANT CONNECT ON DATABASE %I TO keepalive', current_database());
        END;
        $$;
    """)


def downgrade() -> None:
    # DROP ROLE fails while the role still holds a grant, so revoke first.
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'keepalive') THEN
                EXECUTE format('REVOKE CONNECT ON DATABASE %I FROM keepalive', current_database());
                DROP ROLE keepalive;
            END IF;
        END;
        $$;
    """)
