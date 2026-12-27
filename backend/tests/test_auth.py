"""Phase 1: sign-in, ownership and seed data."""

import json
import os
import uuid
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache

import jwt
import pytest

from tests.conftest import demo

SECRET = "test-secret-test-secret-test-secret-1234"


def test_demo_seeds_two_profiles(user_a, client):
    h, profiles = user_a
    names = [p["name"] for p in profiles]
    assert names == ["Asha Raman (sample)", "Raman Krishnan (sample)"]
    asha, father = profiles
    assert asha["sex"] == "female" and asha["age"] == 52 and father["relation"] == "father"
    assert father["age"] == 79 and asha["time_zone"] == "Asia/Kolkata"
    reports = client.get(f"/profiles/{asha['id']}/reports", headers=h).json()
    assert len(reports) == 7 and all(r["status"] == "confirmed" and r["reader"] == "seed" for r in reports)
    dates = sorted(date.fromisoformat(r["taken_on"]) for r in reports)
    # v3: the latest report is 8 days old, matching Figma ("You had LDL checked 8 days ago")
    from app.clock import local_today

    class P:
        time_zone = "Asia/Kolkata"

    assert dates[-1] == local_today(P()) - timedelta(days=8) and (dates[-1] - dates[0]).days >= 3 * 360
    assert len(client.get(f"/profiles/{father['id']}/reports", headers=h).json()) == 3


def test_seed_values_went_through_standardise(user_a, client):
    h, (asha, _) = user_a
    dash = client.get(f"/profiles/{asha['id']}/dashboard", headers=h).json()
    hba1c = next(m for m in dash["markers"] if m["code"] == "hba1c")
    assert [x["value"] for x in hba1c["history"]] == [5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2]
    assert hba1c["latest"]["status"] == "borderline" and hba1c["trend"]["direction"] == "rising"
    codes = {m["code"] for m in dash["markers"]}
    for c in ("total_cholesterol", "ldl", "hdl", "triglycerides", "haemoglobin", "creatinine", "vitamin_d", "tsh"):
        assert c in codes
    vit = next(m for m in dash["markers"] if m["code"] == "vitamin_d")
    assert len(vit["history"]) == 6  # the nmol/L report was converted, not dropped (v3: not in the latest report)


def test_seed_vitals_medicines_reminders(user_a, client):
    h, (asha, _) = user_a
    vitals = client.get(f"/profiles/{asha['id']}/vitals", headers=h).json()
    daily = [v for v in vitals if v["heart_rate"] is not None]  # v3 also seeds a BP week and a blood sugar
    assert len(daily) == 14 and vitals[0] == daily[0]
    assert vitals[0]["assessment"] == "unusual"
    assert all(v["assessment"] != "unusual" for v in vitals[1:])
    assert sum(1 for v in vitals if v["bp_session"]) == 14 and any(v["blood_sugar"] == 96 for v in vitals)
    assert len(client.get(f"/profiles/{asha['id']}/medicines", headers=h).json()) == 2
    rem = client.get(f"/profiles/{asha['id']}/reminders", headers=h).json()
    assert len(rem) == 2 and sum(r["overdue"] for r in rem) == 1


def _fill(path: str, ids: dict) -> str:
    import re

    for k, v in ids.items():
        path = path.replace("{" + k + "}", v)
    return re.sub(r"\{[a-z_]+\}", str(uuid.uuid4()), path)  # any other id: a well-formed one


BODIES = {
    ("POST", "/profiles/{pid}/reports/{rid}/confirm"): {
        "taken_on": "2025-01-01",
        "lab_name": "x",
        "rows": [{"raw_name": "HbA1c", "raw_value": "6", "raw_unit": "%"}],
    },
    ("POST", "/profiles/{pid}/vitals"): {"heart_rate": 70},
    ("POST", "/profiles/{pid}/medicines"): {"name": "x"},
    ("POST", "/profiles/{pid}/medicines/{mid}/doses"): {},
    ("POST", "/profiles/{pid}/reminders"): {"title": "x", "due_on": "2030-01-01"},
    ("PATCH", "/profiles/{pid}/reminders/{reminder_id}"): {"done": True},
    ("POST", "/profiles/{pid}/events"): {"kind": "note", "title": "x", "on": "2025-01-01"},
    ("POST", "/profiles/{pid}/ask"): {"question": "How is my HbA1c?"},
    ("POST", "/profiles/{pid}/shares"): {"days": 7, "consent": True},
    # version 3
    ("PATCH", "/profiles/{pid}"): {"time_zone": "Australia/Sydney"},
    ("POST", "/profiles/{pid}/check-in"): {"energy": "low"},
    ("POST", "/profiles/{pid}/daily-logs"): {"sleep_hours": 7},
    ("POST", "/profiles/{pid}/symptoms"): {"description": "headache"},
    ("PATCH", "/profiles/{pid}/symptoms/{sid}"): {"add_to_visit": True},
    ("POST", "/profiles/{pid}/imports"): {"source": "csv", "totals": [{"date": "2026-01-01", "type": "steps",
                                                                      "value": 1000}]},
    ("POST", "/profiles/{pid}/workouts"): {"kind": "walk", "title": "Walk", "minutes": 20},
    ("POST", "/profiles/{pid}/workouts/{wid}/sets"): {"exercise_id": "chair_squat", "reps": 10},
    ("POST", "/profiles/{pid}/goals"): {"title": "x"},
    ("PATCH", "/profiles/{pid}/goals/{gid}"): {"active": False},
    ("POST", "/profiles/{pid}/recovery-plans"): {"title": "x", "days": 7},
    ("POST", "/profiles/{pid}/recovery-plans/{plan_id}/steps"): {"title": "x"},
    ("POST", "/profiles/{pid}/recovery-plans/{plan_id}/pain"): {"pain": 3},
    ("POST", "/profiles/{pid}/check-ups"): {"title": "x"},
    ("PATCH", "/profiles/{pid}/check-ups/{cid}"): {"note": "x"},
    ("POST", "/profiles/{pid}/visits"): {"title": "x", "starts_at": "2030-01-01T10:00:00"},
    ("POST", "/profiles/{pid}/visits/{vid}/questions"): {"text": "x"},
    ("PATCH", "/profiles/{pid}/visits/{vid}/questions/{qid}"): {"chosen": False},
    ("POST", "/profiles/{pid}/visits/{vid}/after"): {"notes": "Repeat HbA1c in 3 months"},
    ("POST", "/profiles/{pid}/visits/{vid}/reminders"): {"reminders": []},
    ("PUT", "/profiles/{pid}/emergency-card"): {"blood_group": "O+"},
}
QUERIES = {"/profiles/{pid}/search": "?q=iron"}


def test_user_a_gets_404_on_every_route_with_user_b_profile(client, user_a, user_b):
    from app.main import app

    ha, _ = user_a
    hb, (b_asha, _) = user_b
    pid = b_asha["id"]
    rid = client.get(f"/profiles/{pid}/reports", headers=hb).json()[0]["id"]
    mid = client.get(f"/profiles/{pid}/medicines", headers=hb).json()[0]["id"]
    rem = client.get(f"/profiles/{pid}/reminders", headers=hb).json()[0]["id"]
    sid = client.post(f"/profiles/{pid}/shares", json={"days": 3, "consent": True}, headers=hb).json()["id"]
    ids = {"pid": pid, "rid": rid, "mid": mid, "reminder_id": rem, "sid": sid}
    checked = 0
    for path, ops in app.openapi()["paths"].items():  # every documented route
        if not path.startswith("/profiles/{pid}"):
            continue
        for method in [m.upper() for m in ops]:
            url = _fill(path, ids)
            if path.endswith("/risk/idrs"):
                url += "?waist_cm=85&activity=either&parents_with_diabetes=1"
            url += QUERIES.get(path, "")
            if method == "POST" and path == "/profiles/{pid}/reports":
                r = client.post(url, headers=ha, files={"file": ("a.pdf", b"%PDF-1.4 test", "application/pdf")})
            else:
                r = client.request(method, url, headers=ha, json=BODIES.get((method, path)))
            assert r.status_code == 404, (method, path, r.status_code, r.text)
            assert "detail" in r.json()
            checked += 1
    assert checked >= 70  # version 3 added about 45 routes
    # B's data is untouched
    assert len(client.get(f"/profiles/{pid}/reports", headers=hb).json()) == 7
    assert client.get(f"/profiles/{pid}/shares", headers=hb).json()[0]["active"] is True


def test_unknown_and_malformed_profile_ids_are_404(client, user_a):
    h, _ = user_a
    assert client.get(f"/profiles/{uuid.uuid4()}/dashboard", headers=h).status_code == 404
    assert client.get("/profiles/not-a-uuid/dashboard", headers=h).status_code == 404


def _token(**over):
    t = datetime.now(UTC)
    claims = {"sub": str(uuid.uuid4()), "aud": "mycareos-demo", "iat": t, "exp": t + timedelta(hours=1), **over}
    return claims


@pytest.mark.parametrize(
    "token",
    [
        jwt.encode(_token(exp=datetime.now(UTC) - timedelta(seconds=5)), SECRET, algorithm="HS256"),
        jwt.encode(_token(), "someone-elses-secret-someone-elses-1", algorithm="HS256"),
        jwt.encode(_token(aud="authenticated"), SECRET, algorithm="HS256"),
        jwt.encode(_token(sub="not-a-uuid"), SECRET, algorithm="HS256"),
        jwt.encode(_token(), None, algorithm="none"),
        "not.a.token",
        "",
    ],
)
def test_bad_tokens_get_401(client, token):
    r = client.get("/profiles", headers={"Authorization": f"Bearer {token}".strip()})
    assert r.status_code == 401
    assert r.json()["detail"].endswith(".")


def test_missing_header_401(client):
    assert client.get("/profiles").status_code == 401
    assert client.get("/profiles", headers={"Authorization": "Basic abc"}).status_code == 401


def test_demo_token_lasts_24_hours(client):
    tok = client.post("/auth/demo").json()["token"]
    claims = jwt.decode(tok, SECRET, algorithms=["HS256"], audience="mycareos-demo")
    assert claims["exp"] - claims["iat"] == 24 * 3600


def test_expired_demo_token_rejected_even_if_profile_exists(client):
    tok = client.post("/auth/demo").json()
    claims = jwt.decode(tok["token"], SECRET, algorithms=["HS256"], audience="mycareos-demo")
    old = jwt.encode({**claims, "exp": claims["iat"] - 1}, SECRET, algorithm="HS256")
    assert client.get("/profiles", headers={"Authorization": f"Bearer {old}"}).status_code == 401


class _Key:
    def __init__(self, key):
        self.key = key


class _FakeJWKS:
    def __init__(self, public_key):
        self.public_key = public_key

    def get_signing_key_from_jwt(self, token):
        return _Key(self.public_key)


@pytest.fixture()
def supabase_mode(settings_env, monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    from app import auth
    from app.config import get_settings

    monkeypatch.setenv("AUTH_MODE", "supabase")
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    get_settings.cache_clear()
    priv = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr(auth, "_jwks_client", lambda url: _FakeJWKS(priv.public_key()))
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c, priv


def _sb_claims(**over):
    t = datetime.now(UTC)
    return {
        "sub": str(uuid.uuid4()),
        "aud": "authenticated",
        "iss": "https://example.supabase.co/auth/v1",
        "iat": t,
        "exp": t + timedelta(hours=1),
        **over,
    }


def test_supabase_mode(supabase_mode):
    client, priv = supabase_mode
    assert client.post("/auth/demo").status_code == 404
    good = jwt.encode(_sb_claims(), priv, algorithm="ES256")
    assert client.get("/profiles", headers={"Authorization": f"Bearer {good}"}).json() == []
    for bad in [
        jwt.encode(_sb_claims(aud="anon"), priv, algorithm="ES256"),
        jwt.encode(_sb_claims(exp=datetime.now(UTC) - timedelta(seconds=1)), priv, algorithm="ES256"),
        jwt.encode(_sb_claims(iss="https://evil.example/auth/v1"), priv, algorithm="ES256"),
        jwt.encode(_sb_claims(), SECRET, algorithm="HS256"),
    ]:  # HS256 is refused in supabase mode
        assert client.get("/profiles", headers={"Authorization": f"Bearer {bad}"}).status_code == 401


def test_demo_users_are_separate(client):
    ha, pa = demo(client)
    hb, pb = demo(client)
    assert {p["id"] for p in pa}.isdisjoint({p["id"] for p in pb})


# AUTH_MODE=both: demo and real accounts side by side ----------------------------------------------
@pytest.fixture()
def both(client, monkeypatch):
    from types import SimpleNamespace

    from cryptography.hazmat.primitives.asymmetric import ec

    from app import auth
    from app.config import get_settings

    if url := os.environ.get("EDGE_SUPABASE_URL"):  # the Edge Function reads this project's public keys from here
        key = edge_key(url)
        return key, status_with(client, f"{url}/auth/v1")

    monkeypatch.setenv("AUTH_MODE", "both")
    monkeypatch.setenv("JWT_SECRET", SECRET)
    monkeypatch.setenv("SUPABASE_URL", "https://x.supabase.co")
    get_settings.cache_clear()
    key = ec.generate_private_key(ec.SECP256R1())
    jwks = SimpleNamespace(get_signing_key_from_jwt=lambda _: SimpleNamespace(key=key.public_key()))
    monkeypatch.setattr(auth, "_jwks_client", lambda url: jwks)
    return key, status_with(client, "https://x.supabase.co/auth/v1")


def status_with(client, issuer):
    def status(signing_key, algorithm, **changes):
        claims = {"sub": str(uuid.uuid4()), "aud": "authenticated", "iss": issuer,
                  "exp": datetime.now(UTC) + timedelta(hours=1), **changes}
        token = jwt.encode(claims, signing_key, algorithm=algorithm)
        return client.get("/profiles", headers={"Authorization": f"Bearer {token}"}).status_code

    return status


@lru_cache
def edge_key(url):
    """A made-up Supabase project: one signing key, with its public half served where the real one would be."""
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from threading import Thread

    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    public = {**json.loads(jwt.algorithms.ECAlgorithm.to_jwk(key.public_key())), "alg": "ES256", "use": "sig"}

    class Keys(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"keys": [public]}).encode())

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", int(url.rsplit(":", 1)[1])), Keys)
    Thread(target=server.serve_forever, daemon=True).start()
    return key


def test_both_accepts_demo_and_real_accounts(both, client):
    key, status = both
    assert status(key, "ES256") == 200
    h, profiles = demo(client)
    assert len(profiles) == 2


def test_both_refuses_tokens_that_mix_the_two(both):
    key, status = both
    assert status(SECRET, "HS256") == 401  # real-account claims signed with the demo secret
    assert status(key, "ES256", aud="mycareos-demo") == 401
    assert status(key, "ES256", iss="https://evil.supabase.co/auth/v1") == 401
    assert status("a-guess-a-guess-a-guess-a-guess-1234", "HS256", aud="mycareos-demo") == 401
    assert status(None, "none") == 401


def test_both_needs_a_private_secret():
    from app.config import DEV_SECRET, Settings

    with pytest.raises(ValueError, match="JWT_SECRET"):
        Settings(auth_mode="both", jwt_secret=DEV_SECRET)
