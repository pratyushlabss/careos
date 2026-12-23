"""Phase 2: every route and every error."""

from datetime import date, timedelta

import pytest

from tests.conftest import SAMPLE_LINES, make_pdf


def test_health_and_security_headers(client):
    r = client.get("/health")
    assert r.json() == {"status": "ok"}
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["cache-control"] == "no-store"


def test_errors_are_plain_sentences(client, user_a):
    h, _ = user_a
    for r in [
        client.get("/nowhere"),
        client.get("/profiles"),
        client.post("/profiles", headers=h, json={"relation": "self"}),
    ]:
        d = r.json()["detail"]
        assert isinstance(d, str) and d[0].isupper() and d.endswith(".")


def test_routes_need_a_token(client, user_a):
    _, (asha, _) = user_a
    for method, url in [
        ("GET", "/profiles"),
        ("GET", f"/profiles/{asha['id']}/dashboard"),
        ("GET", "/me/export"),
        ("DELETE", "/me/data"),
        ("POST", "/normalise"),
        ("POST", "/anomaly"),
        ("POST", "/trend"),
    ]:
        assert client.request(method, url).status_code == 401


# Profiles ---------------------------------------------------------------------------
def test_profiles_create_and_consent(client, user_a):
    h, _ = user_a
    body = {"name": "Me", "relation": "self", "sex": "male", "birth_year": 1980}
    r = client.post("/profiles", headers=h, json=body)
    assert r.status_code == 422 and "consent" in r.json()["detail"]
    r = client.post("/profiles", headers=h, json={**body, "consent": True})
    assert r.status_code == 201 and r.json()["age"] == date.today().year - 1980
    assert len(client.get("/profiles", headers=h).json()) == 3
    assert client.post("/profiles", headers=h, json={**body, "consent": True, "sex": "x"}).status_code == 422
    future = {**body, "consent": True, "birth_year": date.today().year + 1}
    assert client.post("/profiles", headers=h, json=future).status_code == 422


def test_dashboard(client, user_a):
    h, (asha, _) = user_a
    d = client.get(f"/profiles/{asha['id']}/dashboard", headers=h).json()
    assert d["alerts"] and d["markers"] and d["latest_vitals"]["assessment"] == "unusual"
    assert d["areas"][0] == "Diabetes"
    m = d["markers"][0]
    assert {"latest", "history", "trend", "about"} <= set(m)


# Reports ----------------------------------------------------------------------------
def upload(client, h, pid, data, name="report.pdf"):
    return client.post(f"/profiles/{pid}/reports", headers=h, files={"file": (name, data, "application/pdf")})


def test_upload_review_confirm_flow(client, user_a, settings_env):
    h, (asha, _) = user_a
    pid = asha["id"]
    r = upload(client, h, pid, make_pdf(SAMPLE_LINES))
    assert r.status_code == 201, r.text
    rep = r.json()
    assert rep["status"] == "needs_review" and rep["reader"] == "pdf_text" and len(rep["rows"]) == 4
    assert rep["taken_on"] == "2025-03-12"
    # drafts do not reach the timeline or the dashboard
    assert all(i.get("report_id") != rep["id"] for i in client.get(f"/profiles/{pid}/timeline", headers=h).json())
    # the file is stored and can be fetched
    f = client.get(f"/profiles/{pid}/reports/{rep['id']}/file", headers=h)
    assert f.status_code == 200 and f.content.startswith(b"%PDF")
    # confirm with one row edited and a forged status that must be ignored
    rows = [{k: x[k] for k in ("raw_name", "raw_value", "raw_unit", "raw_range")} for x in rep["rows"]]
    rows[0]["status"], rows[0]["value"] = "in_range", 1.0
    rows[3]["raw_value"] = "19"
    r = client.post(
        f"/profiles/{pid}/reports/{rep['id']}/confirm",
        headers=h,
        json={"taken_on": "2025-03-12", "lab_name": "City Lab", "rows": rows},
    )
    assert r.status_code == 200, r.text
    conf = r.json()
    assert conf["status"] == "confirmed"
    hba = next(x for x in conf["rows"] if x["marker_code"] == "hba1c")
    assert hba["value"] == 6.4 and hba["status"] == "borderline" and hba["edited"] is False
    assert next(x for x in conf["rows"] if x["marker_code"] == "vitamin_d")["edited"] is True
    tl = client.get(f"/profiles/{pid}/timeline", headers=h).json()
    assert any(i.get("report_id") == rep["id"] for i in tl)
    one = client.get(f"/profiles/{pid}/reports/{rep['id']}", headers=h).json()
    assert one["rows"][0]["about"] and "previous" in one["rows"][0]
    # confirming twice is refused
    again = client.post(
        f"/profiles/{pid}/reports/{rep['id']}/confirm", headers=h, json={"taken_on": "2025-03-12", "rows": rows}
    )
    assert again.status_code == 409


def test_upload_errors(client, user_a, monkeypatch):
    h, (asha, _) = user_a
    pid = asha["id"]
    pdf = make_pdf(SAMPLE_LINES)
    assert upload(client, h, pid, pdf).status_code == 201
    dup = upload(client, h, pid, pdf, name="renamed.pdf")
    assert dup.status_code == 409 and "already uploaded" in dup.json()["detail"]
    big = b"%PDF-1.4\n" + b"0" * (8 * 1024 * 1024)
    r = upload(client, h, pid, big)
    assert r.status_code == 413 and "8 MB" in r.json()["detail"]
    r = upload(client, h, pid, b"MZ\x90\x00 not a report", name="report.pdf")  # name lies; bytes decide
    assert r.status_code == 415
    assert upload(client, h, pid, b"").status_code == 422


def test_upload_rate_limit(client, user_a, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "upload_per_hour", 2)
    h, (asha, _) = user_a
    codes = [upload(client, h, asha["id"], make_pdf(SAMPLE_LINES + [f"Note {i}|1"])).status_code for i in range(3)]
    assert codes == [201, 201, 429]


def test_photo_without_ai_becomes_manual_report(client, user_a):
    h, (asha, _) = user_a
    png = b"\x89PNG\r\n\x1a\n" + b"\x01" * 100
    r = client.post(f"/profiles/{asha['id']}/reports", headers=h, files={"file": ("p.png", png, "image/png")})
    assert r.status_code == 201
    rep = r.json()
    assert rep["reader"] == "manual" and rep["rows"] == [] and "Type the values" in rep["message"]
    # user types values; a row with an issue gets a 422 naming it
    bad = client.post(
        f"/profiles/{asha['id']}/reports/{rep['id']}/confirm",
        headers=h,
        json={
            "taken_on": str(date.today()),
            "rows": [
                {"raw_name": "HbA1c", "raw_value": "6.0", "raw_unit": "%"},
                {"raw_name": "Vit D", "raw_value": "18"},
            ],
        },
    )
    assert bad.status_code == 422
    assert "row 2 (Vit D): Unit missing" in bad.json()["detail"] and bad.json()["issues"][0]["row"] == 2
    ok = client.post(
        f"/profiles/{asha['id']}/reports/{rep['id']}/confirm",
        headers=h,
        json={"taken_on": str(date.today()), "rows": [{"raw_name": "Vit D", "raw_value": "18", "raw_unit": "ng/mL"}]},
    )
    assert ok.status_code == 200 and ok.json()["rows"][0]["edited"] is True


def test_confirm_errors(client, user_a):
    h, (asha, _) = user_a
    rep = upload(client, h, asha["id"], make_pdf(SAMPLE_LINES)).json()
    url = f"/profiles/{asha['id']}/reports/{rep['id']}/confirm"
    row = {"raw_name": "HbA1c", "raw_value": "6", "raw_unit": "%"}
    future = str(date.today() + timedelta(days=1))
    assert client.post(url, headers=h, json={"taken_on": future, "rows": [row]}).status_code == 422
    assert "at least one" in client.post(url, headers=h, json={"taken_on": "2025-01-01", "rows": []}).json()["detail"]
    r = client.post(
        url, headers=h, json={"taken_on": "2025-01-01", "rows": [{"raw_name": "Unknown thing", "raw_value": "x"}]}
    )
    assert r.status_code == 422 and "row 1" in r.json()["detail"]
    choose = client.post(
        url,
        headers=h,
        json={"taken_on": "2025-01-01", "rows": [{**row, "raw_name": "odd name", "marker_code": "hba1c"}]},
    )
    assert choose.status_code == 200


def test_reports_list_get_delete(client, user_a, settings_env):
    h, (asha, _) = user_a
    pid = asha["id"]
    rep = upload(client, h, pid, make_pdf(SAMPLE_LINES)).json()
    assert len(client.get(f"/profiles/{pid}/reports", headers=h).json()) == 8
    stored = list((settings_env / "storage").rglob("*.pdf"))
    assert len(stored) == 1
    assert client.delete(f"/profiles/{pid}/reports/{rep['id']}", headers=h).status_code == 204
    assert not stored[0].exists()
    assert client.get(f"/profiles/{pid}/reports/{rep['id']}", headers=h).status_code == 404
    assert client.delete(f"/profiles/{pid}/reports/{rep['id']}", headers=h).status_code == 404
    assert client.get(f"/profiles/{pid}/reports/nonsense", headers=h).status_code == 404
    seed = client.get(f"/profiles/{pid}/reports", headers=h).json()[0]
    assert client.get(f"/profiles/{pid}/reports/{seed['id']}/file", headers=h).status_code == 404


# Timeline, vitals, medicines, reminders, events ------------------------------------
def test_timeline_newest_first_and_filter(client, user_a):
    h, (asha, _) = user_a
    tl = client.get(f"/profiles/{asha['id']}/timeline", headers=h).json()
    dates = [i["date"] for i in tl]
    assert dates == sorted(dates, reverse=True)
    assert {i["kind"] for i in tl} >= {"report", "visit", "prescription", "medicine"}
    only = client.get(f"/profiles/{asha['id']}/timeline?kind=visit", headers=h).json()
    assert only and all(i["kind"] == "visit" for i in only)
    assert client.get(f"/profiles/{asha['id']}/timeline?kind=bogus", headers=h).status_code == 422


def test_vitals(client, user_a):
    h, (asha, father) = user_a
    url = f"/profiles/{asha['id']}/vitals"
    usual = client.post(url, headers=h, json={"heart_rate": 72, "systolic": 124, "diastolic": 80})
    assert usual.status_code == 201 and usual.json()["assessment"] == "usual"
    odd = client.post(url, headers=h, json={"heart_rate": 130}).json()
    assert odd["assessment"] == "unusual" and "heart_rate" in odd["unusual"]
    learning = client.post(f"/profiles/{father['id']}/vitals", headers=h, json={"heart_rate": 70}).json()
    assert learning["assessment"] == "learning"
    assert client.post(url, headers=h, json={}).status_code == 422
    assert client.post(url, headers=h, json={"systolic": 120}).status_code == 422
    assert client.post(url, headers=h, json={"systolic": 80, "diastolic": 90}).status_code == 422
    assert client.post(url, headers=h, json={"heart_rate": 900}).status_code == 422
    future = (date.today() + timedelta(days=2)).isoformat() + "T08:00:00Z"
    assert client.post(url, headers=h, json={"heart_rate": 70, "taken_at": future}).status_code == 422
    assert client.get(url, headers=h).json()[0]["heart_rate"] == 130


def test_very_high_bp_creates_urgent_alert(client, user_a):
    h, (asha, _) = user_a
    client.post(f"/profiles/{asha['id']}/vitals", headers=h, json={"systolic": 185, "diastolic": 100})
    a = client.get(f"/profiles/{asha['id']}/alerts", headers=h).json()["alerts"]
    assert a[0]["level"] == "urgent" and a[0]["rule"] == "bp_very_high"
    assert a[0]["text"].endswith("If you feel unwell, call 112 (India) or 000 (Australia).")


def test_medicines_and_doses(client, user_a):
    h, (asha, _) = user_a
    url = f"/profiles/{asha['id']}/medicines"
    meds = client.get(url, headers=h).json()
    iron = next(m for m in meds if m["name"].startswith("Iron"))
    # v3 seed (Figma): iron already taken today, 6 of the last 7 days; vitamin D3 not yet today
    assert iron["adherence_7d"] == {"taken": 6, "expected": 7, "percent": 86} and iron["taken_today"]
    vit = next(m for m in meds if m["name"] == "Vitamin D3")
    assert not vit["taken_today"]
    r = client.post(f"{url}/{vit['id']}/doses", headers=h, json={})
    assert r.status_code == 201 and r.json()["taken_today"] and r.json()["adherence_7d"]["taken"] == 6
    assert client.post(f"{url}/{vit['id']}/doses", headers=h).json()["adherence_7d"]["taken"] == 6  # idempotent
    fut = {"taken_on": str(date.today() + timedelta(days=1))}
    assert client.post(f"{url}/{iron['id']}/doses", headers=h, json=fut).status_code == 422
    new = client.post(url, headers=h, json={"name": "Metformin", "dose": "500 mg", "schedule": "Daily"})
    assert new.status_code == 201 and new.json()["adherence_7d"]["expected"] == 1
    assert client.post(url, headers=h, json={"name": ""}).status_code == 422
    assert client.post(f"{url}/not-an-id/doses", headers=h).status_code == 404


def test_reminders(client, user_a):
    h, (asha, _) = user_a
    url = f"/profiles/{asha['id']}/reminders"
    r = client.post(url, headers=h, json={"title": "Dentist", "due_on": "2030-05-01"})
    assert r.status_code == 201 and not r.json()["overdue"]
    overdue = next(x for x in client.get(url, headers=h).json() if x["overdue"])
    done = client.patch(f"{url}/{overdue['id']}", headers=h, json={"done": True}).json()
    assert done["done"] and not done["overdue"]
    alerts = client.get(f"/profiles/{asha['id']}/alerts", headers=h).json()["alerts"]
    assert not any(a["rule"] == "reminder_overdue" for a in alerts)
    assert client.patch(f"{url}/{overdue['id']}", headers=h, json={"done": False}).json()["overdue"]
    assert client.post(url, headers=h, json={"title": "x"}).status_code == 422
    assert client.patch(f"{url}/bad", headers=h, json={"done": True}).status_code == 404


def test_events(client, user_a):
    h, (asha, _) = user_a
    url = f"/profiles/{asha['id']}/events"
    r = client.post(url, headers=h, json={"kind": "visit", "title": "Cardiology", "on": "2026-01-02", "notes": "ok"})
    assert r.status_code == 201 and r.json()["on"] == "2026-01-02"
    assert client.post(url, headers=h, json={"kind": "party", "title": "x", "on": "2026-01-02"}).status_code == 422
    assert any(e["title"] == "Cardiology" for e in client.get(url, headers=h).json())


# Alerts, IDRS, summary --------------------------------------------------------------
def test_alerts_for_seed(client, user_a):
    h, (asha, _) = user_a
    a = client.get(f"/profiles/{asha['id']}/alerts", headers=h).json()["alerts"]
    rules = {(x["marker_code"], x["level"]) for x in a}
    assert ("haemoglobin", "attention") in rules and ("vitamin_d", "attention") in rules
    assert ("hba1c", "watch") in rules
    assert any(x["rule"] == "reminder_overdue" for x in a)
    assert all({"level", "rule", "value", "report_id"} <= set(x) for x in a)
    order = [x["level"] for x in a]
    assert order == sorted(order, key=["urgent", "attention", "watch"].index)


@pytest.mark.parametrize(
    "waist,activity,parents,score,band",
    [
        (75, "both", 0, 30, "moderate"),
        (85, "either", 1, 70, "high"),
        (95, "neither", 2, 100, "high"),
        (79.9, "both", 0, 30, "moderate"),
        (80, "both", 0, 40, "moderate"),
        (90, "both", 0, 50, "moderate"),
    ],
)
def test_idrs_female_50_plus(client, user_a, waist, activity, parents, score, band):
    h, (asha, _) = user_a
    r = client.get(
        f"/profiles/{asha['id']}/risk/idrs?waist_cm={waist}&activity={activity}&parents_with_diabetes={parents}",
        headers=h,
    ).json()
    assert r["score"] == score and r["band"] == band and "not a diagnosis" in r["note"]


def test_idrs_errors(client, user_a):
    h, (asha, _) = user_a
    base = f"/profiles/{asha['id']}/risk/idrs"
    assert client.get(f"{base}?waist_cm=85&activity=lots&parents_with_diabetes=0", headers=h).status_code == 422
    assert client.get(f"{base}?waist_cm=85&activity=both&parents_with_diabetes=3", headers=h).status_code == 422
    assert client.get(f"{base}?activity=both&parents_with_diabetes=0", headers=h).status_code == 422
    p = client.post("/profiles", headers=h, json={"name": "No age", "consent": True}).json()
    r = client.get(f"/profiles/{p['id']}/risk/idrs?waist_cm=85&activity=both&parents_with_diabetes=0", headers=h)
    assert r.status_code == 422 and "birth year" in r.json()["detail"]


def test_idrs_bands_pure():
    from app.idrs import idrs

    assert idrs(30, "male", 89, "both", 0) == {**idrs(30, "male", 89, "both", 0), "score": 0, "band": "low"}
    assert idrs(34, "male", 90, "both", 0)["score"] == 10
    assert idrs(35, "male", 99, "both", 0)["score"] == 30 and idrs(35, "male", 99, "both", 0)["band"] == "moderate"
    assert idrs(49, "male", 100, "either", 0)["points"] == {"age": 20, "waist": 20, "activity": 20, "family_history": 0}
    assert idrs(20, "female", 70, "either", 0)["band"] == "low"  # 20
    assert idrs(50, "female", 70, "both", 2)["band"] == "moderate"  # 50
    assert idrs(50, "female", 80, "both", 2)["band"] == "high"  # 60


def test_summary_pdf_is_one_page(client, user_a):
    h, (asha, _) = user_a
    r = client.get(f"/profiles/{asha['id']}/summary.pdf", headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    import io

    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(r.content))
    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    assert "HbA1c" in text and "does not diagnose" in text


# ML endpoints ---------------------------------------------------------------------
def test_ml_endpoints(client, user_a):
    h, _ = user_a
    assert (
        client.post("/normalise", headers=h, json={"name": "S. Cholesterol"}).json()["marker_code"]
        == "total_cholesterol"
    )
    hist = [{"heart_rate": 70 + i % 3} for i in range(10)]
    assert (
        client.post("/anomaly", headers=h, json={"history": hist, "reading": {"heart_rate": 71}}).json()["assessment"]
        == "usual"
    )
    pts = [{"date": f"202{i}-01-01", "value": v} for i, v in enumerate([5.4, 5.6, 5.9, 6.2])]
    assert client.post("/trend", headers=h, json={"points": pts, "min_change": 0.3}).json()["direction"] == "rising"
    assert client.post("/trend", headers=h, json={"points": pts, "min_change": 0}).status_code == 422
    assert client.post("/normalise", headers=h, json={"name": ""}).status_code == 422


def test_markers_catalog(client, user_a):
    h, _ = user_a
    assert client.get("/markers").status_code == 401
    m = client.get("/markers", headers=h).json()
    assert len(m) == 32 and {"code", "name", "unit", "units"} <= set(m[0])


def test_cors_allows_only_the_website(client):
    ok = client.options("/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    bad = client.options("/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers
