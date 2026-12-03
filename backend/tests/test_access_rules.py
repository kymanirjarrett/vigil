"""Allow-side tests the guards were missing: the right people get in, and the
rules on who may change what hold. Each pairs with an existing 403 test."""
import pytest
from conftest import PASSWORD, auth_header

from guest import GUEST_EMAIL
from models import User

LOGIN, REFRESH = "/api/v1/auth/login", "/api/v1/auth/refresh"


def session(client, user):
    res = client.post(LOGIN, json={"email": user.email, "password": PASSWORD})
    assert res.status_code == 200
    return res.json()


# ── Admin routes work for admins ──────────────────────────────────────────────

@pytest.mark.parametrize("method,path", [
    ("get",    "/api/v1/admin/users"),
    ("get",    "/api/v1/admin/permissions"),
    ("post",   "/api/v1/admin/users/{target}/unlock"),
    ("delete", "/api/v1/admin/users/{target}/sessions"),
    ("post",   "/api/v1/admin/roles/analyst/permissions/alerts:trigger"),
    ("delete", "/api/v1/admin/roles/analyst/permissions/jobs:read"),
])
def test_admin_can_use_every_admin_route(client, make_user, method, path):
    admin, target = make_user("admin"), make_user("analyst")
    url = path.format(target=target.id)
    try:
        assert getattr(client, method)(url, headers=auth_header(admin)).status_code in (200, 201)
        assert getattr(client, method)(url, headers=auth_header(make_user("analyst"))).status_code == 403
    finally:
        # Role grants are seed data that per-test cleanup keeps: undo the change.
        if "/roles/" in url:
            undo = "delete" if method == "post" else "post"
            getattr(client, undo)(url, headers=auth_header(admin))


def test_permission_grant_applies_immediately(client, make_user):
    admin, analyst = make_user("admin"), make_user("analyst")
    alert = {"job_name": "customer-data-pipeline", "recipient_email": "oncall@example.com"}
    assert client.post("/api/v1/alerts/trigger", json=alert, headers=auth_header(analyst)).status_code == 403
    grant = "/api/v1/admin/roles/analyst/permissions/alerts:trigger"
    client.post(grant, headers=auth_header(admin))
    try:
        assert client.post("/api/v1/alerts/trigger", json=alert, headers=auth_header(analyst)).status_code == 200
    finally:
        client.delete(grant, headers=auth_header(admin))


# ── Rules on PATCH /admin/users ───────────────────────────────────────────────

def patch_user(client, admin, target_id, body):
    return client.patch(f"/api/v1/admin/users/{target_id}", json=body, headers=auth_header(admin))


def test_admin_changes_an_analysts_role(client, make_user, db):
    admin, target = make_user("admin"), make_user("analyst")
    assert patch_user(client, admin, target.id, {"role": "admin"}).status_code == 200
    db.refresh(target)
    assert target.role == "admin"


def test_admin_cannot_change_own_account(client, make_user):
    admin = make_user("admin")
    assert patch_user(client, admin, admin.id, {"role": "analyst"}).status_code == 400


def test_guest_account_cannot_be_changed(client, make_user, guest_headers, db):
    guest = db.query(User).filter(User.email == GUEST_EMAIL).one()
    assert patch_user(client, make_user("admin"), guest.id, {"role": "admin"}).status_code == 400
    db.refresh(guest)
    assert guest.role == "guest"


@pytest.mark.parametrize("role", ["guest", "superuser"])
def test_role_must_be_admin_or_analyst(client, make_user, role):
    assert patch_user(client, make_user("admin"), make_user("analyst").id, {"role": role}).status_code == 400


def test_deactivated_user_loses_access(client, make_user):
    admin, user = make_user("admin"), make_user("analyst")
    tokens = session(client, user)
    assert patch_user(client, admin, user.id, {"is_active": False}).status_code == 200
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert me.status_code == 401
    assert client.post(REFRESH, json={"refresh_token": tokens["refresh_token"]}).status_code == 401


# ── Sessions and logout stay with their owner ─────────────────────────────────

def session_ids(client, access):
    res = client.get("/api/v1/auth/sessions", headers={"Authorization": f"Bearer {access}"})
    return [s["id"] for s in res.json()["sessions"]]


def test_cannot_revoke_another_users_session(client, make_user):
    a, b = session(client, make_user("analyst")), session(client, make_user("analyst"))
    b_session = session_ids(client, b["access_token"])[0]
    res = client.delete(f"/api/v1/auth/sessions/{b_session}",
                        headers={"Authorization": f"Bearer {a['access_token']}"})
    assert res.status_code == 404
    assert client.post(REFRESH, json={"refresh_token": b["refresh_token"]}).status_code == 200


def test_can_revoke_own_session(client, make_user):
    user = make_user("analyst")
    first, second = session(client, user), session(client, user)
    first_id = [i for i in session_ids(client, second["access_token"])][-1]
    for sid in session_ids(client, second["access_token"]):
        if sid == first_id:
            res = client.delete(f"/api/v1/auth/sessions/{sid}",
                                headers={"Authorization": f"Bearer {second['access_token']}"})
            assert res.status_code == 200
    statuses = {client.post(REFRESH, json={"refresh_token": t["refresh_token"]}).status_code
                for t in (first, second)}
    assert statuses == {200, 401}  # exactly one session chain was revoked


def test_logout_revokes_only_this_device(client, make_user):
    user = make_user("analyst")
    laptop, phone = session(client, user), session(client, user)
    client.post("/api/v1/auth/logout", json={"refresh_token": laptop["refresh_token"]},
                headers={"Authorization": f"Bearer {laptop['access_token']}"})
    assert client.post(REFRESH, json={"refresh_token": laptop["refresh_token"]}).status_code == 401
    assert client.post(REFRESH, json={"refresh_token": phone["refresh_token"]}).status_code == 200


def test_logout_with_someone_elses_token_revokes_nothing(client, make_user):
    a, b = session(client, make_user("analyst")), session(client, make_user("analyst"))
    client.post("/api/v1/auth/logout", json={"refresh_token": b["refresh_token"]},
                headers={"Authorization": f"Bearer {a['access_token']}"})
    assert client.post(REFRESH, json={"refresh_token": b["refresh_token"]}).status_code == 200


def test_guest_logout_keeps_other_visitors_signed_in(client):
    one, two = client.post("/api/v1/auth/guest").json(), client.post("/api/v1/auth/guest").json()
    client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {one['access_token']}"})
    assert client.post(REFRESH, json={"refresh_token": two["refresh_token"]}).status_code == 200


# ── Alert recipients are masked for everyone but user admins ──────────────────

def test_alert_history_masks_recipients_for_non_admins(client, make_user, guest_headers):
    admin = make_user("admin")
    client.post("/api/v1/alerts/trigger", headers=auth_header(admin),
                json={"job_name": "customer-data-pipeline", "recipient_email": "visitor@example.com"})

    def recipients(headers):
        return [a["recipient"] for a in client.get("/api/v1/history/alerts", headers=headers).json()["alerts"]]

    assert recipients(auth_header(admin)) == ["visitor@example.com"]
    assert recipients(auth_header(make_user("analyst"))) == ["v***@example.com"]
    assert recipients(guest_headers) == ["v***@example.com"]


# ── Read permissions are enforced ─────────────────────────────────────────────

@pytest.mark.parametrize("perm,path", [
    ("jobs:read",      "/api/v1/glue/jobs"),
    ("anomalies:read", "/api/v1/anomalies/summary"),
    ("anomalies:read", "/api/v1/history/anomalies"),
    ("alerts:read",    "/api/v1/history/alerts"),
])
def test_revoking_a_read_permission_blocks_its_routes(client, make_user, perm, path):
    admin, analyst = make_user("admin"), make_user("analyst")
    grant = f"/api/v1/admin/roles/analyst/permissions/{perm}"
    assert client.get(path, headers=auth_header(analyst)).status_code == 200
    client.delete(grant, headers=auth_header(admin))
    try:
        assert client.get(path, headers=auth_header(analyst)).status_code == 403
    finally:
        client.post(grant, headers=auth_header(admin))
    assert client.get(path, headers=auth_header(analyst)).status_code == 200


def test_scan_records_and_summary_only_reads(client, make_user):
    headers = auth_header(make_user())
    summary = client.get("/api/v1/anomalies/summary", headers=headers)
    scan = client.post("/api/v1/anomalies/scan", headers=headers)
    assert summary.status_code == scan.status_code == 200
    assert summary.json()["anomaly_count"] == scan.json()["anomaly_count"]


def test_admin_user_list_is_paginated(client, make_user):
    admin = make_user("admin")
    for _ in range(3):
        make_user("analyst")
    page = client.get("/api/v1/admin/users?page=2&page_size=2", headers=auth_header(admin)).json()
    assert page["total"] == 4 and len(page["users"]) == 2 and page["page"] == 2
