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


def test_admin_change_is_not_committed_without_its_audit_row(client, make_user, db, monkeypatch):
    """The role change and its audit record share one transaction."""
    import contextlib

    from conftest import auth_header

    import routers.admin as admin_router
    admin, target = make_user("admin"), make_user("analyst")

    def failing_log(db, *args, **kwargs):
        raise RuntimeError("audit write failed")

    monkeypatch.setattr(admin_router, "log_action", failing_log)
    with contextlib.suppress(RuntimeError):
        client.patch(f"/api/v1/admin/users/{target.id}", json={"role": "admin"}, headers=auth_header(admin))
    db.expire_all()
    assert db.get(type(target), target.id).role == "analyst"
