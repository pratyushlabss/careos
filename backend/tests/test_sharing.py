import hashlib
from datetime import timedelta

from sqlalchemy import select

from app.models import AuditLog, Share, now


def share(client, h, pid, days=7, consent=True):
    return client.post(f"/profiles/{pid}/shares", headers=h, json={"days": days, "consent": consent})


def test_share_link_flow_and_revocation(client, user_a, db_session):
    h, (asha, _) = user_a
    r = share(client, h, asha["id"])
    assert r.status_code == 201
    body = r.json()
    token = body["token"]
    assert body["path"] == f"/shared#{token}" and len(token) >= 43
    # only the hash is stored
    stored = db_session.scalar(select(Share).where(Share.id == body["id"]))
    assert stored.token_hash == hashlib.sha256(token.encode()).hexdigest() and token not in stored.token_hash
    # the list never shows the token again
    listed = client.get(f"/profiles/{asha['id']}/shares", headers=h).json()
    assert listed[0]["active"] and "token" not in listed[0]
    # doctor view: no sign-in needed
    s = client.get(f"/shared/{token}")
    assert s.status_code == 200 and s.json()["profile"]["name"] == "Asha Raman (sample)"
    assert s.json()["markers"] and s.headers["cache-control"] == "no-store"
    pdf = client.get(f"/shared/{token}/summary.pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    # revoke
    assert client.delete(f"/profiles/{asha['id']}/shares/{body['id']}", headers=h).status_code == 204
    gone = client.get(f"/shared/{token}")
    assert gone.status_code == 404 and "expired or was revoked" in gone.json()["detail"]
    assert client.get(f"/shared/{token}/summary.pdf").status_code == 404
    assert client.get(f"/profiles/{asha['id']}/shares", headers=h).json()[0]["active"] is False
    actions = [a.action for a in db_session.scalars(select(AuditLog))]
    assert {"share", "shared_view", "revoke"} <= set(actions)


def test_share_expiry(client, user_a, db_session):
    h, (asha, _) = user_a
    body = share(client, h, asha["id"], days=1).json()
    assert client.get(f"/shared/{body['token']}").status_code == 200
    s = db_session.get(Share, body["id"])
    s.expires_at = now() - timedelta(seconds=1)
    db_session.commit()
    assert client.get(f"/shared/{body['token']}").status_code == 404


def test_share_validation(client, user_a):
    h, (asha, _) = user_a
    assert share(client, h, asha["id"], consent=False).status_code == 422
    assert share(client, h, asha["id"], days=0).status_code == 422
    assert share(client, h, asha["id"], days=31).status_code == 422
    assert share(client, h, asha["id"], days=30).status_code == 201
    assert client.get("/shared/made-up-token").status_code == 404
    assert client.delete(f"/profiles/{asha['id']}/shares/not-a-uuid", headers=h).status_code == 404


def test_export_and_delete_everything(client, user_a, user_b, db_session, settings_env):
    from tests.conftest import SAMPLE_LINES, make_pdf

    h, (asha, father) = user_a
    hb, _ = user_b
    client.post(
        f"/profiles/{asha['id']}/reports",
        headers=h,
        files={"file": ("r.pdf", make_pdf(SAMPLE_LINES), "application/pdf")},
    )
    token = share(client, h, asha["id"]).json()["token"]
    ex = client.get("/me/export", headers=h)
    assert ex.status_code == 200 and "attachment" in ex.headers["content-disposition"]
    data = ex.json()
    assert len(data["profiles"]) == 2 and len(data["profiles"][0]["reports"]) == 8
    assert list((settings_env / "storage").rglob("*.pdf"))
    assert client.delete("/me/data", headers=h).status_code == 204
    assert client.get("/profiles", headers=h).json() == []
    assert not list((settings_env / "storage").rglob("*.pdf"))
    assert client.get(f"/shared/{token}").status_code == 404
    assert len(client.get("/profiles", headers=hb).json()) == 2  # other users untouched
    actions = [a.action for a in db_session.scalars(select(AuditLog))]
    assert {"upload", "export", "delete"} <= set(actions)
