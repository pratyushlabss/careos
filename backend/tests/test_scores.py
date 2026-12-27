"""The condition scores from ml/mycareos_ml.ipynb. The HTTP tests also run against the Edge Function."""

from datetime import date, timedelta

from tests.conftest import make_pdf

UNWELL = {"HbA1c": ("9.4", "%"), "Fasting glucose": ("210", "mg/dL"), "HDL cholesterol": ("34", "mg/dL"),
          "Triglycerides": ("290", "mg/dL"), "Creatinine": ("1.6", "mg/dL")}
WELL = {"HbA1c": ("5.2", "%"), "Fasting glucose": ("88", "mg/dL"), "HDL cholesterol": ("60", "mg/dL"),
        "Triglycerides": ("80", "mg/dL"), "Creatinine": ("0.7", "mg/dL")}


def person(client, h, **body):
    r = client.post("/profiles", headers=h, json={"name": "Score Test", "consent": True, **body})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def add(client, h, pid, rows, days_ago=5):
    lines = [f"{name}|{v}|{u}" for name, (v, u) in rows.items()]
    rid = client.post(f"/profiles/{pid}/reports", headers=h,
                      files={"file": ("r.pdf", make_pdf(["City Lab", *lines]), "application/pdf")}).json()["id"]
    body = {"taken_on": (date.today() - timedelta(days=days_ago)).isoformat(),
            "rows": [{"raw_name": n, "raw_value": v, "raw_unit": u} for n, (v, u) in rows.items()]}
    r = client.post(f"/profiles/{pid}/reports/{rid}/confirm", headers=h, json=body)
    assert r.status_code == 200, r.text


def get(client, h, pid):
    r = client.get(f"/profiles/{pid}/risk/scores", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def test_scores_follow_the_results(client, user_a):
    h, _ = user_a
    year = date.today().year
    ill = person(client, h, birth_year=year - 66, sex="male")
    well = person(client, h, birth_year=year - 30, sex="female")
    add(client, h, ill, UNWELL)
    add(client, h, well, WELL)
    a, b = ({s["code"]: s for s in get(client, h, p)["scores"]} for p in (ill, well))
    assert set(a) == {"diabetes", "heart_disease", "high_blood_pressure", "kidney_signs"}  # liver was too weak
    assert a["diabetes"]["score"] >= 70 and b["diabetes"]["score"] <= 5
    assert a["diabetes"]["ask_doctor"] and not b["diabetes"]["ask_doctor"]
    assert a["diabetes"]["why"][0] == {"code": "hba1c", "name": "HbA1c", "raises": True}
    assert all(a[c]["score"] > b[c]["score"] for c in a)
    assert a["heart_disease"]["mostly_age_sex"] and not a["diabetes"]["mostly_age_sex"]


def test_blood_pressure_is_used(client, user_a):
    h, _ = user_a
    pid = person(client, h, birth_year=date.today().year - 50, sex="female")
    add(client, h, pid, WELL)
    before = get(client, h, pid)
    r = client.post(f"/profiles/{pid}/vitals", headers=h, json={"systolic": 172, "diastolic": 96})
    assert r.status_code == 201, r.text
    after = get(client, h, pid)
    score = lambda r: next(s["score"] for s in r["scores"] if s["code"] == "high_blood_pressure")  # noqa: E731
    assert not before["pressure_used"] and after["pressure_used"] and score(after) > score(before) + 10


def test_no_score_when_it_should_not(client, user_a):
    h, _ = user_a
    year = date.today().year
    cases = [({}, "age"), ({"birth_year": year - 12, "sex": "male"}, "young"), ({"birth_year": year - 40}, "sex"),
             ({"birth_year": year - 40, "sex": "other"}, "sex"), ({"birth_year": year - 40, "sex": "male"}, "few")]
    for body, code in cases:
        r = get(client, h, person(client, h, **body))
        assert r["scores"] == [] and r["reason"]["code"] == code and "not a diagnosis" in r["note"], (body, r)
    pid = person(client, h, birth_year=year - 30, sex="female")
    add(client, h, pid, WELL)
    assert client.patch(f"/profiles/{pid}", headers=h, json={"pregnant": True}).status_code == 200
    assert get(client, h, pid)["reason"]["code"] == "pregnant"


def test_old_and_unconfirmed_results_do_not_count(client, user_a):
    h, _ = user_a
    pid = person(client, h, birth_year=date.today().year - 40, sex="male")
    add(client, h, pid, UNWELL, days_ago=400)
    lines = [f"{n}|{v}|{u}" for n, (v, u) in UNWELL.items()]
    client.post(f"/profiles/{pid}/reports", headers=h,
                files={"file": ("n.pdf", make_pdf(["Lab", *lines]), "application/pdf")})
    r = get(client, h, pid)
    assert r["used"] == 0 and r["reason"]["code"] == "few"


def test_only_a_raised_score_says_ask_a_doctor():
    from app.scores import scores

    for age in (25, 45, 65, 80):
        for sex in ("female", "male"):
            for hba1c in (5.0, 5.8, 7.5):
                r = scores(age, sex, False, {"hba1c": hba1c, "hdl": 48, "creatinine": 0.9}, (124, 78))
                assert all(s["score"] > s["typical"] for s in r["scores"] if s["ask_doctor"]), r
