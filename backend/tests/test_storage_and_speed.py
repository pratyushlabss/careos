"""File storage never hides a failure, and lists do not run one query per row."""

import httpx
import pytest
from sqlalchemy import event, select

from app import storage
from app.db import SessionLocal, get_engine
from app.models import Profile, Report

PDF = b"%PDF-1.4 not a real report"


def supabase(handler):
    return storage.SupabaseStorage("https://x.supabase.co", "key", "reports", httpx.MockTransport(handler))


def test_missing_file_is_none_but_an_error_is_raised():
    gone = supabase(lambda r: httpx.Response(400, json={"error": "not_found", "message": "Object not found"}))
    assert gone.get("a/b.pdf") is None
    with pytest.raises(httpx.HTTPStatusError):
        supabase(lambda r: httpx.Response(500)).get("a/b.pdf")


def test_failed_delete_is_raised():
    with pytest.raises(httpx.HTTPStatusError):
        supabase(lambda r: httpx.Response(503)).delete("a/b.pdf")


def test_deletes_go_in_batches():
    sent = []

    def handler(request):
        sent.append(request.read().count(b".pdf"))
        return httpx.Response(200, json=[])

    supabase(handler).delete(*(f"p/{i}.pdf" for i in range(1500)))
    assert sent == [1000, 500]


class Broken:
    def delete(self, *keys):
        raise RuntimeError("storage is down")


def upload(client, h, pid):
    return client.post(f"/profiles/{pid}/reports", headers=h, files={"file": ("r.pdf", PDF, "application/pdf")})


def test_data_is_kept_when_its_files_cannot_be_deleted(client, user_a, monkeypatch):
    h, profiles = user_a
    assert upload(client, h, profiles[0]["id"]).status_code == 201
    monkeypatch.setattr("app.services.get_storage", Broken)
    with pytest.raises(RuntimeError):
        client.delete("/me/data", headers=h)
    assert len(client.get("/profiles", headers=h).json()) == len(profiles)


def test_delete_my_data_removes_files_and_rows(client, user_a, settings_env):
    h, profiles = user_a
    assert upload(client, h, profiles[0]["id"]).status_code == 201
    assert [p for p in (settings_env / "storage").rglob("*") if p.is_file()]
    assert client.delete("/me/data", headers=h).status_code == 204
    assert not [p for p in (settings_env / "storage").rglob("*") if p.is_file()]
    with SessionLocal() as db:
        ids = [p["id"] for p in profiles]
        assert not db.scalars(select(Profile.id).where(Profile.id.in_(ids))).all()
        assert not db.scalars(select(Report.id).where(Report.profile_id.in_(ids))).all()


def test_no_file_is_left_when_an_upload_fails(client, user_a, settings_env, monkeypatch):
    h, profiles = user_a

    def crash(*_):
        raise RuntimeError("could not read")

    monkeypatch.setattr("app.routes.reports.read_report", crash)
    with pytest.raises(RuntimeError):
        upload(client, h, profiles[0]["id"])
    assert not [p for p in (settings_env / "storage").rglob("*") if p.is_file()]


@pytest.mark.parametrize(("path", "most"), [("reports", 3), ("workouts", 3), ("medicines", 3), ("symptoms", 3),
                                            ("timeline", 5), ("dashboard", 4), ("today", 16)])
def test_query_count_does_not_grow(client, user_a, path, most):
    h, profiles = user_a
    asked = []

    def count(conn, cursor, statement, *_):
        asked.append(statement)

    event.listen(get_engine(), "before_cursor_execute", count)
    try:
        assert client.get(f"/profiles/{profiles[0]['id']}/{path}", headers=h).status_code == 200
    finally:
        event.remove(get_engine(), "before_cursor_execute", count)
    assert len(asked) <= most, "\n".join(asked)
