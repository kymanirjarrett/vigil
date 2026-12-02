"""guest can trigger simulated alerts

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-12-01 00:00:00.000000

alerts:trigger:sample lets the shared guest run the anomaly scan and record a
simulated alert, so the demo ends on the alert going out. The route only
honours it on sample data (DATA_SOURCE=seed), where no email is ever sent, and
fixes the recipient so the public demo never stores a visitor's address.
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'd0e1f2a3b4c5'
down_revision: Union[str, None] = 'c9d0e1f2a3b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        INSERT INTO permissions (id, name) VALUES (gen_random_uuid(), 'alerts:trigger:sample')
        ON CONFLICT (name) DO NOTHING;
    """)
    op.execute("""
        INSERT INTO role_permissions (id, role_id, permission_id)
        SELECT gen_random_uuid(), r.id, p.id
        FROM roles r JOIN permissions p ON p.name = 'alerts:trigger:sample'
        WHERE r.name = 'guest'
        ON CONFLICT (role_id, permission_id) DO NOTHING;
    """)


def downgrade() -> None:
    op.execute("""
        DELETE FROM role_permissions rp USING permissions p
        WHERE rp.permission_id = p.id AND p.name = 'alerts:trigger:sample';
    """)
    op.execute("DELETE FROM permissions WHERE name = 'alerts:trigger:sample';")
