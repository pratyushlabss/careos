import inspect
import io
import os
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("JWT_SECRET", "test-secret-test-secret-test-secret-1234")
for k in ("GROQ_API_KEY", "NVIDIA_API_KEY"):  # never call a real provider from tests
    os.environ[k] = ""


@pytest.fixture()
def settings_env(tmp_path, monkeypatch):
    pg = os.environ.get("TEST_DATABASE_URL")  # set in CI to run every test on PostgreSQL with the migration
    monkeypatch.setenv("DATABASE_URL", pg or f"sqlite:///{tmp_path / 'test.db'}")
    monkeypatch.setenv("STORAGE_DIR", str(tmp_path / "storage"))
    if folder := os.environ.get("EDGE_STORAGE_DIR"):  # the function's own folder, empty for each test
        for old in Path(folder).iterdir():
            shutil.rmtree(old)
        (tmp_path / "storage").symlink_to(folder)
    monkeypatch.setenv("STORAGE_MODE", "local")  # backend/.env may point at the real Supabase bucket
    monkeypatch.setenv("AUTH_MODE", "demo")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("NVIDIA_API_KEY", "")
    from app import db, ratelimit
    from app.config import get_settings

    get_settings.cache_clear()
    db.reset_caches()
    ratelimit.reset()
    if pg:
        from sqlalchemy import text

        with db.get_engine().begin() as conn:
            conn.execute(text("truncate profiles, audit_log cascade"))
    yield tmp_path
    get_settings.cache_clear()
    db.reset_caches()


EDGE_URL = os.environ.get("EDGE_URL")  # the same HTTP tests against the Supabase Edge Function (scripts/test_edge.sh)
# These change Python's own clock or functions, which another process cannot see.
IN_PROCESS = {"monkeypatch", "caplog", "frozen", "supabase_mode"}


def pytest_collection_modifyitems(items):
    if not EDGE_URL:
        return
    for item in items:
        if "client" not in item.fixturenames:
            item.add_marker(pytest.mark.skip(reason="does not call the API"))
        elif IN_PROCESS & set(inspect.signature(item.function).parameters):
            item.add_marker(pytest.mark.skip(reason="changes the Python process"))


@pytest.fixture()
def client(settings_env):
    if EDGE_URL:
        import httpx

        with httpx.Client(base_url=EDGE_URL, timeout=30) as c:
            yield c
        return
    from app.main import app

    with TestClient(app) as c:
        yield c


def demo(client):
    r = client.post("/auth/demo")
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    profiles = client.get("/profiles", headers=h).json()
    return h, profiles


@pytest.fixture()
def user_a(client):
    return demo(client)


@pytest.fixture()
def user_b(client):
    return demo(client)


@pytest.fixture()
def db_session(client):
    from app.db import SessionLocal

    s = SessionLocal()
    yield s
    s.close()


def make_pdf(lines: list[str]) -> bytes:
    """A text PDF; columns separated by wide gaps, like a lab report."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    y = 800
    for line in lines:
        x = 40
        for col in line.split("|"):
            c.drawString(x, y, col.strip())
            x += 150
        y -= 18
    c.save()
    return buf.getvalue()


SAMPLE_LINES = [
    "City Diagnostics Laboratory (fictional)",
    "Patient: Test Person|Sample collected: 12/03/2025",
    "Test|Result|Unit|Reference range",
    "HbA1c|6.4|%|4.0 - 5.6",
    "Fasting Blood Sugar|118|mg/dL|70 - 99",
    "Serum Creatinine|0.9|mg/dL|0.5 - 1.1",
    "Vitamin D (25-OH)|21|ng/mL|30 - 100",
]
