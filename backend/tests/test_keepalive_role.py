"""The keepalive role can run SELECT 1 and read nothing."""
import pytest
from sqlalchemy import text
from sqlalchemy.exc import ProgrammingError

from database import engine


@pytest.fixture
def as_keepalive():
    with engine.connect() as conn:
        conn.execute(text("SET LOCAL ROLE keepalive"))  # undone by the rollback on close
        yield conn


def test_can_run_select_1(as_keepalive):
    assert as_keepalive.execute(text("SELECT 1")).scalar() == 1


def test_has_no_privileges_on_any_table(as_keepalive):
    readable = as_keepalive.execute(text(
        "SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' "
        "AND has_table_privilege(oid, 'SELECT, INSERT, UPDATE, DELETE')"
    )).scalars().all()
    assert readable == []
    with pytest.raises(ProgrammingError, match="permission denied"):
        as_keepalive.execute(text("SELECT * FROM public.users"))


def test_role_attributes():
    with engine.connect() as conn:
        role = conn.execute(text(
            "SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolinherit, rolreplication, "
            "rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = 'keepalive'"
        )).one()
    assert tuple(role) == (True, False, False, False, False, False, False, 2)
