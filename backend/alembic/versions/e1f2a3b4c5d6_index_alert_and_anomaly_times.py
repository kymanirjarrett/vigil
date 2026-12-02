"""index alert_log.sent_at and anomaly_events.detected_at

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-12-02 00:00:00.000000

Both columns are sorted and filtered on (last alert, trends, history), so
reads stay fast as the demo's simulated alerts accumulate.
"""
from typing import Sequence, Union

from alembic import op


revision: str = 'e1f2a3b4c5d6'
down_revision: Union[str, None] = 'd0e1f2a3b4c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index("ix_alert_log_sent_at", "alert_log", ["sent_at"])
    op.create_index("ix_anomaly_events_detected_at", "anomaly_events", ["detected_at"])


def downgrade() -> None:
    op.drop_index("ix_anomaly_events_detected_at", table_name="anomaly_events")
    op.drop_index("ix_alert_log_sent_at", table_name="alert_log")
