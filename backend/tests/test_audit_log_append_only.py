"""audit_log rejects UPDATE and DELETE at the database level."""
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from database import engine


@pytest.fixture
def entry_id(make_user):
    user = make_user("analyst")
    row_id = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO audit_log (id, user_id, action) VALUES (:id, :uid, 'test')"),
                     {"id": row_id, "uid": user.id})
    return row_id, user.id


@pytest.mark.parametrize("sql", [
    "UPDATE audit_log SET action = 'tampered' WHERE id = :id",
    "UPDATE audit_log SET user_id = NULL, action = 'tampered' WHERE id = :id",
    "DELETE FROM audit_log WHERE id = :id",
])
def test_update_and_delete_are_rejected(entry_id, sql):
    with pytest.raises(DBAPIError, match="append-only"), engine.begin() as conn:
        conn.execute(text(sql), {"id": entry_id[0]})


def test_deleting_a_user_keeps_their_audit_rows(entry_id):
    row_id, user_id = entry_id
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM users WHERE id = :uid"), {"uid": user_id})
        row = conn.execute(text("SELECT user_id, action FROM audit_log WHERE id = :id"),
                           {"id": row_id}).one()
    assert row.user_id is None
    assert row.action == "test"
