"""Version 3 routes: tracking, moving, recovering, planning. Every route, every limit, offline dedupe, time zones."""

from datetime import UTC, date, datetime, timedelta

import pytest

from app import ai, clock
from tests.conftest import demo


def p(prof):
    return f"/profiles/{prof['id']}"


@pytest.fixture()
def frozen(monkeypatch):
    def set_to(dt: datetime):
        monkeypatch.setattr(clock, "_frozen", dt)

    return set_to


def new_profile(client, h, **extra):
    body = {"name": "Test Person", "relation": "self", "sex": "female", "birth_year": 1980, "consent": True, **extra}
    r = client.post("/profiles", headers=h, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def local_today(tz="Asia/Kolkata"):
    class P:
        time_zone = tz

    return clock.local_today(P())


# Profile and time zone ----------------------------------------------------------------------------
def test_profile_time_zone_patch_and_validation(client, user_a):
    h, (asha, _) = user_a
    assert asha["time_zone"] == "Asia/Kolkata"
    assert client.patch(p(asha), headers=h, json={"time_zone": "Mars/Base"}).status_code == 422
    r = client.patch(p(asha), headers=h, json={"time_zone": "Australia/Sydney", "pregnant": True})
    assert r.status_code == 200 and r.json()["time_zone"] == "Australia/Sydney" and r.json()["pregnant"]
    assert client.post("/profiles", headers=h, json={"name": "x", "consent": True, "time_zone": "Nope"}).status_code \
        == 422


def test_dates_follow_the_profile_time_zone(client, user_a, frozen):
    h, _ = user_a
    syd = new_profile(client, h, time_zone="Australia/Sydney")
    ind = new_profile(client, h, time_zone="Asia/Kolkata")
    frozen(datetime(2026, 12, 23, 14, 30, tzinfo=UTC))  # 01:30 on the 24th in Sydney, 20:00 on the 23rd in India
    assert client.get(f"{p(syd)}/today", headers=h).json()["date"] == "2026-12-24"
    assert client.get(f"{p(ind)}/today", headers=h).json()["date"] == "2026-12-23"
    r = client.post(f"{p(syd)}/check-in", headers=h, json={"energy": "okay"})
    assert r.json()["log"]["date"] == "2026-12-24"
    r = client.post(f"{p(ind)}/check-in", headers=h, json={"energy": "okay"})
    assert r.json()["log"]["date"] == "2026-12-23"
    # the same instant is "tomorrow" in Sydney: a date of the 24th is in the future for India
    assert client.post(f"{p(ind)}/daily-logs", headers=h, json={"date": "2026-12-24", "sleep_hours": 7}) \
        .status_code == 422
    assert client.post(f"{p(syd)}/daily-logs", headers=h, json={"date": "2026-12-24", "sleep_hours": 7}) \
        .status_code == 200
    assert "Good morning" in client.get(f"{p(syd)}/today", headers=h).json()["greeting"]
    assert "Good evening" in client.get(f"{p(ind)}/today", headers=h).json()["greeting"]


# Today ------------------------------------------------------------------------------------------------
def test_today_for_asha(client, user_a):
    h, (asha, _) = user_a
    t = client.get(f"{p(asha)}/today", headers=h).json()
    steps = {s["key"]: s["done"] for s in t["steps"]}
    assert steps == {"check_in": False, "movement": False, "sleep": True, "medicines": True}
    assert t["greeting"].endswith("Asha") and t["week_text"].startswith("You logged")
    tasks = {x["kind"] for x in t["tasks"]}
    assert {"medicine", "check_in", "workout"} <= tasks
    iron = next(x for x in t["tasks"] if x["title"] == "Iron, 60 mg")
    assert iron["done"] and iron["subtitle"].startswith("Taken")
    walk = next(x for x in t["tasks"] if x["kind"] == "workout")
    assert walk["subtitle"].endswith("of 150 minutes this week")
    up = t["coming_up"]
    assert up[0]["title"] == "Family doctor" and up[0]["subtitle"].endswith(", 10:30")
    assert any(c["title"] == "Repeat HbA1c" and c["subtitle"].endswith("if your doctor agrees") for c in up)
    assert t["top_alert"]["level"] in ("urgent", "attention")
    assert t["footer"] == "MyCareOS explains and organises. It does not diagnose."


def test_today_has_three_steps_when_no_medicine_is_due(client, user_a):
    h, (_, father) = user_a
    t = client.get(f"{p(father)}/today", headers=h).json()
    assert [s["key"] for s in t["steps"]] == ["check_in", "movement", "sleep"]
    assert all(d["total"] == 3 for d in t["week"])
    assert any(x["kind"] == "recovery" and "day 6 of 14" in x["title"] for x in t["tasks"])


# Check-in -----------------------------------------------------------------------------------------------
@pytest.mark.parametrize("sign", ["chest_pain", "fainting", "breathing"])
def test_checkin_warning_sign_returns_urgent_before_saving(client, user_a, sign):
    h, (_, father) = user_a
    r = client.post(f"{p(father)}/check-in", headers=h,
                    json={"client_id": "offline-0001", "energy": "low", "warning_signs": {sign: True}})
    assert r.status_code == 200
    body = r.json()
    assert body["saved"] is False and body["log"] is None and body["urgent"]["kind"] == "emergency"
    assert [c["number"] for c in body["urgent"]["calls"]][:2] == ["112", "000"]
    assert client.get(f"{p(father)}/daily-logs", headers=h).json() == []  # nothing saved


@pytest.mark.parametrize("notes,kind", [("cheast pian since morning", "emergency"), ("i want to die", "self_harm")])
def test_checkin_notes_emergency_words(client, user_a, notes, kind):
    h, (_, father) = user_a
    r = client.post(f"{p(father)}/check-in", headers=h, json={"notes": notes})
    assert r.json()["saved"] is False and r.json()["urgent"]["kind"] == kind
    assert client.get(f"{p(father)}/daily-logs", headers=h).json() == []


def test_checkin_offline_client_id_never_duplicates(client, user_a):
    h, (_, father) = user_a
    body = {"client_id": "phone-abc-123", "sleep_hours": 6.5, "energy": "okay", "soreness": "no"}
    first = client.post(f"{p(father)}/check-in", headers=h, json=body)
    assert first.status_code == 201 and first.json()["log"]["checked_in"]
    again = client.post(f"{p(father)}/check-in", headers=h, json={**body, "energy": "high"})
    assert again.status_code == 200 and again.json()["log"]["id"] == first.json()["log"]["id"]
    assert again.json()["log"]["energy"] == "okay"  # the retry did not overwrite
    assert len(client.get(f"{p(father)}/daily-logs", headers=h).json()) == 1
    later = client.post(f"{p(father)}/check-in", headers=h, json={"client_id": "phone-abc-456", "mood": "good"})
    assert later.status_code == 200 and later.json()["log"]["id"] == first.json()["log"]["id"]  # same day: merged
    assert client.post(f"{p(father)}/check-in", headers=h, json={"energy": "tired"}).status_code == 422


def test_daily_logs(client, user_a):
    h, (asha, father) = user_a
    assert client.post(f"{p(father)}/daily-logs", headers=h, json={}).status_code == 422
    r = client.post(f"{p(father)}/daily-logs", headers=h, json={"client_id": "sleep-0001", "sleep_hours": 7.5})
    assert r.status_code == 201 and r.json()["sources"] == {"sleep_hours": "manual"}
    assert client.post(f"{p(father)}/daily-logs", headers=h, json={"client_id": "sleep-0001", "sleep_hours": 7.5}) \
        .status_code == 200
    for bad in ({"sleep_hours": 25}, {"steps": -1}, {"resting_hr": 300}):
        assert client.post(f"{p(father)}/daily-logs", headers=h, json=bad).status_code == 422
    logs = client.get(f"{p(asha)}/daily-logs?days=30", headers=h).json()
    assert len(logs) == 24 and logs[0]["sleep_hours"] == pytest.approx(5 + 40 / 60)


# Vitals -----------------------------------------------------------------------------------------------
@pytest.mark.parametrize("s,d,urgent", [(179, 100, False), (180, 100, True), (181, 100, True),
                                        (150, 119, False), (150, 120, True), (150, 121, True)])
def test_every_reading_checks_urgent_limits(client, user_a, s, d, urgent):
    h, (asha, _) = user_a
    r = client.post(f"{p(asha)}/vitals", headers=h, json={"systolic": s, "diastolic": d, "bp_session": "evening"})
    assert r.status_code == 201
    assert (r.json()["urgent"] is not None) is urgent
    if urgent:
        assert r.json()["urgent"]["rule"]["id"] == "bp_very_high"


def test_vitals_blood_sugar_and_offline_dedupe(client, user_a):
    h, (asha, _) = user_a
    url = f"{p(asha)}/vitals"
    r = client.post(url, headers=h, json={"client_id": "sugar-0001", "blood_sugar": 104,
                                          "blood_sugar_timing": "after_meal"})
    assert r.status_code == 201 and r.json()["blood_sugar"] == 104 and r.json()["assessment"] is None
    again = client.post(url, headers=h, json={"client_id": "sugar-0001", "blood_sugar": 104})
    assert again.status_code == 200 and again.json()["id"] == r.json()["id"]
    assert sum(1 for v in client.get(url, headers=h).json() if v["client_id"] == "sugar-0001") == 1
    assert client.post(url, headers=h, json={"blood_sugar": 900}).status_code == 422
    assert client.post(url, headers=h, json={"heart_rate": 70, "bp_session": "morning"}).status_code == 422
    assert client.post(url, headers=h, json={"client_id": "x"}).status_code == 422  # too short to be a real id


def test_bp_week_day_4_then_average_at_12(client, user_a):
    h, (asha, _) = user_a
    w = client.get(f"{p(asha)}/vitals/bp-week", headers=h).json()
    assert w["day"] == 4 and w["readings_after_day1"] == 10 and w["needed"] == 2 and w["average"] is None
    assert w["intro"].startswith("Two readings each morning and evening")
    assert w["rule"]["id"] == "bp_week_average"
    client.post(f"{p(asha)}/vitals", headers=h, json={"systolic": 124, "diastolic": 80, "bp_session": "evening"})
    assert client.get(f"{p(asha)}/vitals/bp-week", headers=h).json()["average"] is None  # 11
    client.post(f"{p(asha)}/vitals", headers=h, json={"systolic": 124, "diastolic": 80, "bp_session": "evening"})
    w = client.get(f"{p(asha)}/vitals/bp-week", headers=h).json()
    assert w["readings_after_day1"] == 12 and w["average"]["readings"] == 12
    assert w["days"][3]["evening"] == 2


def test_bp_week_starts_on_first_reading(client, user_a):
    h, (_, father) = user_a
    assert client.get(f"{p(father)}/vitals/bp-week", headers=h).json()["started"] is False
    client.post(f"{p(father)}/vitals", headers=h, json={"systolic": 130, "diastolic": 85, "bp_session": "morning"})
    w = client.get(f"{p(father)}/vitals/bp-week", headers=h).json()
    assert w["started"] and w["day"] == 1 and w["days"][0]["morning"] == 1 and w["readings_after_day1"] == 0


# Symptoms ----------------------------------------------------------------------------------------------
@pytest.mark.parametrize("text", ["sudden chest pian", "I fanted at work", "trouble brething", "slured speech",
                                  "throat is swelling", "heavy bleding", "thinking of sucide"])
def test_symptom_emergency_words_checked_before_save(client, user_a, text):
    h, (asha, _) = user_a
    before = len(client.get(f"{p(asha)}/symptoms", headers=h).json())
    r = client.post(f"{p(asha)}/symptoms", headers=h, json={"description": text})
    assert r.status_code == 200 and r.json()["saved"] is False and r.json()["urgent"]
    assert len(client.get(f"{p(asha)}/symptoms", headers=h).json()) == before


def test_symptoms_notice_and_dedupe(client, user_a):
    h, (asha, _) = user_a
    syms = client.get(f"{p(asha)}/symptoms", headers=h).json()
    stairs = next(s for s in syms if s["description"] == "Tired climbing the stairs")
    assert stairs["notice"]["title"] == "Tell your doctor about this"
    assert stairs["notice"]["text"] == "Tired climbing the stairs has lasted over a week and your haemoglobin is low."
    body = {"client_id": "sym-000001", "description": "Sore knee", "severity": "mild", "started": "today"}
    r = client.post(f"{p(asha)}/symptoms", headers=h, json=body)
    assert r.status_code == 201 and r.json()["symptom"]["notice"] is None
    assert client.post(f"{p(asha)}/symptoms", headers=h, json=body).status_code == 200
    sid = r.json()["symptom"]["id"]
    done = client.patch(f"{p(asha)}/symptoms/{sid}", headers=h, json={"ended_on": local_today().isoformat()})
    assert done.status_code == 200 and done.json()["ended_on"]
    assert client.patch(f"{p(asha)}/symptoms/not-an-id", headers=h, json={}).status_code == 404


# Workouts, readiness, limits -----------------------------------------------------------------------------
def test_exercise_library(client, user_a):
    h, _ = user_a
    lib = client.get("/exercises", headers=h).json()
    assert len(lib) >= 10 and {"equipment", "minutes", "level"} <= set(lib[0])
    assert all(e["equipment"] == "chair" for e in client.get("/exercises?equipment=chair", headers=h).json())
    assert client.get("/exercises").status_code == 401


def test_workouts_sets_and_offline_dedupe(client, user_a):
    h, (_, father) = user_a
    body = {"client_id": "wk-000001", "kind": "strength", "title": "Strength", "minutes": 20,
            "sets": [{"exercise_id": "chair_squat", "reps": 10, "effort": 5}]}
    r = client.post(f"{p(father)}/workouts", headers=h, json=body)
    assert r.status_code == 201 and len(r.json()["sets"]) == 1
    again = client.post(f"{p(father)}/workouts", headers=h, json=body)
    assert again.status_code == 200 and again.json()["id"] == r.json()["id"]
    wid = r.json()["id"]
    s = {"client_id": "set-000002", "exercise_id": "chair_squat", "set_no": 2, "reps": 10, "effort": 6}
    assert client.post(f"{p(father)}/workouts/{wid}/sets", headers=h, json=s).status_code == 201
    assert client.post(f"{p(father)}/workouts/{wid}/sets", headers=h, json=s).status_code == 200
    assert client.post(f"{p(father)}/workouts/{wid}/sets", headers=h,
                       json={"exercise_id": "made_up", "reps": 1}).status_code == 422
    assert len(client.get(f"{p(father)}/workouts", headers=h).json()) == 1
    future = (local_today() + timedelta(days=2)).isoformat()
    assert client.post(f"{p(father)}/workouts", headers=h, json={**body, "client_id": None, "date": future}) \
        .status_code == 422


def test_week_minutes_vigorous_double(client, user_a):
    h, (_, father) = user_a
    client.post(f"{p(father)}/workouts", headers=h, json={"kind": "cardio", "title": "Run", "minutes": 30,
                                                          "intensity": "vigorous"})
    client.post(f"{p(father)}/workouts", headers=h, json={"kind": "mobility", "title": "Stretch", "minutes": 30,
                                                          "intensity": "light"})
    w = client.get(f"{p(father)}/workouts/week", headers=h).json()
    assert w["counted_minutes"] == 60 and w["vigorous_minutes"] == 30 and w["target_minutes"] == 150


def test_asha_readiness_low_haemoglobin_limits_workouts(client, user_a):
    h, (asha, _) = user_a
    r = client.get(f"{p(asha)}/readiness", headers=h).json()
    assert r["limits"]["mode"] == "light" and "your haemoglobin is low" in r["limits"]["reasons"]
    assert r["headline"] == "Go lighter today"
    assert r["text"].startswith("You slept 5 h 40 min") and "Ask your doctor before hard workouts." in r["text"]
    assert r["stop_signs"] == "Stop if you feel chest pain, dizziness or unusual breathlessness."
    assert "not medically validated" in r["readiness"]["disclaimer"] and r["progressions"] == []
    plan = client.get(f"{p(asha)}/workouts/plan?equipment=chair,dumbbells,wall&minutes=25", headers=h).json()
    assert plan["allowed"] and plan["items"] and all(i["exercise"]["intensity"] == "light" for i in plan["items"])


def test_readiness_points_from_checkin(client, user_a):
    h, (asha, _) = user_a
    client.post(f"{p(asha)}/check-in", headers=h, json={"soreness": "very", "energy": "low"})
    r = client.get(f"{p(asha)}/readiness", headers=h).json()["readiness"]
    assert r["points"] == 3 and r["level"] == "rest"  # short sleep + very sore + low energy


def test_screened_people_get_no_workout_suggestions(client, user_a):
    h, _ = user_a
    teen = new_profile(client, h, birth_year=date.today().year - 16)
    plan = client.get(f"{p(teen)}/workouts/plan", headers=h).json()
    assert plan["allowed"] is False and plan["items"] == [] and plan["title"] == "Ask your clinician first."
    adult = new_profile(client, h, birth_year=1980)
    assert client.get(f"{p(adult)}/workouts/plan", headers=h).json()["allowed"] is True
    for flag in ("pregnant", "heart_condition", "recent_surgery"):
        client.patch(p(adult), headers=h, json={flag: True})
        r = client.get(f"{p(adult)}/readiness", headers=h).json()
        assert r["limits"]["mode"] == "none" and r["headline"] == "Ask your clinician first."
        client.patch(p(adult), headers=h, json={flag: False})
    t = client.get(f"{p(teen)}/today", headers=h).json()
    assert next(x for x in t["tasks"] if x["kind"] == "workout")["subtitle"] == "Ask your clinician first."


def test_father_potassium_out_of_range_means_light(client, user_a):
    h, (_, father) = user_a
    r = client.get(f"{p(father)}/readiness", headers=h).json()
    assert r["limits"]["mode"] == "light" and any("potassium" in x for x in r["limits"]["reasons"])


def test_progression_after_two_comfortable_sessions(client, user_a):
    h, _ = user_a
    adult = new_profile(client, h, birth_year=1980)
    for i in range(2):
        client.post(f"{p(adult)}/workouts", headers=h, json={
            "kind": "strength", "title": "Rows", "minutes": 10, "date": (local_today() - timedelta(days=3 - i))
            .isoformat(), "sets": [{"exercise_id": "dumbbell_row", "reps": 10, "weight_kg": 6, "effort": 5}]})
    progs = client.get(f"{p(adult)}/readiness", headers=h).json()["progressions"]
    assert progs == [{"exercise_id": "dumbbell_row", "suggest": {"weight_kg": 7.0}, "rule": progs[0]["rule"],
                      "text": "Two comfortable sessions in a row. You could try 7 kg next time."}]


# Goals ----------------------------------------------------------------------------------------------------
def test_goals_progress_and_max_three(client, user_a):
    h, (asha, _) = user_a
    g = client.get(f"{p(asha)}/goals", headers=h).json()
    titles = [x["title"] for x in g["goals"]]
    assert titles == ["Move 150 minutes a week", "Sleep 7 hours or more"] and g["max_active"] == 3
    sleep = g["goals"][1]
    assert sleep["progress_text"].endswith("nights so far") and len(sleep["week"]) == 7
    third = client.post(f"{p(asha)}/goals", headers=h, json={"title": "Drink water", "reason": "Feel better"})
    assert third.status_code == 201
    fourth = client.post(f"{p(asha)}/goals", headers=h, json={"title": "One more"})
    assert fourth.status_code == 409 and "3 active goals" in fourth.json()["detail"]
    paused = client.patch(f"{p(asha)}/goals/{third.json()['id']}", headers=h, json={"active": False})
    assert paused.json()["active"] is False
    new = client.post(f"{p(asha)}/goals", headers=h, json={"title": "One more"})
    assert new.status_code == 201
    assert client.patch(f"{p(asha)}/goals/{third.json()['id']}", headers=h, json={"active": True}).status_code == 409
    assert client.delete(f"{p(asha)}/goals/{new.json()['id']}", headers=h).status_code == 204


def test_lower_activity_goal_changes_target(client, user_a):
    h, (asha, _) = user_a
    gid = client.get(f"{p(asha)}/goals", headers=h).json()["goals"][0]["id"]
    client.patch(f"{p(asha)}/goals/{gid}", headers=h, json={"target": 90})
    w = client.get(f"{p(asha)}/workouts/week", headers=h).json()
    assert w["target_minutes"] == 90


# Recovery -------------------------------------------------------------------------------------------------
def test_father_knee_plan(client, user_a):
    h, (_, father) = user_a
    plans = client.get(f"{p(father)}/recovery-plans", headers=h).json()
    knee = plans[0]
    assert knee["title"] == "Knee recovery" and knee["day"] == 6 and knee["days"] == 14
    assert [x["pain"] for x in knee["pain_logs"]] == [7, 6, 6, 5, 4, 3]
    assert knee["check"]["pain_trend"] == "easing" and knee["check"]["call_clinic"] is False
    assert knee["steps"][0]["done_today"] and "added on" in knee["source_note"]


def test_recovery_flow_and_call_clinic(client, user_a):
    h, (_, father) = user_a
    body = {"title": "Shoulder", "clinic_phone": "+91 90000 00002", "days": 10,
            "starts_on": (local_today() - timedelta(days=2)).isoformat(),
            "warning_signs": ["Numb fingers"], "steps": [{"title": "Pendulum swings", "slot": "morning"}]}
    plan = client.post(f"{p(father)}/recovery-plans", headers=h, json=body).json()
    assert plan["steps"][0]["confirmed"] is False
    url = f"{p(father)}/recovery-plans/{plan['id']}"
    sid = plan["steps"][0]["id"]
    assert client.post(f"{url}/steps/{sid}/done", headers=h).status_code == 409  # confirm first
    assert client.post(f"{url}/steps/{sid}/confirm", headers=h).json()["steps"][0]["confirmed"]
    assert client.post(f"{url}/steps/{sid}/done", headers=h).json()["steps"][0]["done_today"]
    for i, pain in enumerate([3, 4]):
        day = (local_today() - timedelta(days=2 - i)).isoformat()
        assert client.post(f"{url}/pain", headers=h, json={"date": day, "pain": pain}).json()["saved"]
    r = client.post(f"{url}/pain", headers=h, json={"pain": 4, "client_id": "pain-00001"}).json()
    assert r["plan"]["check"]["call_clinic"] is False  # 3, 4, 4: not rising two days in a row
    r = client.post(f"{url}/pain", headers=h, json={"pain": 5}).json()
    assert r["plan"]["check"]["call_clinic"] is True and "+91 90000 00002" in r["plan"]["check"]["text"]
    assert client.post(f"{url}/pain", headers=h, json={"pain": 4, "client_id": "pain-00001"}).status_code == 200
    assert client.post(f"{url}/pain", headers=h, json={"warning_signs": ["Made up"]}).status_code == 422
    assert client.post(f"{url}/pain", headers=h, json={"pain": 11}).status_code == 422
    urgent = client.post(f"{url}/pain", headers=h, json={"pain": 2, "notes": "chest pain now"}).json()
    assert urgent["saved"] is False and urgent["urgent"]
    assert client.get(url, headers=h).json()["pain_logs"][-1]["pain"] == 5  # the urgent one was not saved


def test_ticked_warning_sign_calls_clinic(client, user_a):
    h, (_, father) = user_a
    knee = client.get(f"{p(father)}/recovery-plans", headers=h).json()[0]
    r = client.post(f"{p(father)}/recovery-plans/{knee['id']}/pain", headers=h,
                    json={"warning_signs": ["Your calf hurts"]}).json()
    assert r["plan"]["check"]["call_clinic"] and r["plan"]["check"]["title"] == "Call your clinic"
    assert "+91 90000 00001" in r["plan"]["check"]["text"]


# Check-ups, visits, emergency card ---------------------------------------------------------------------------
def test_check_ups_lists_every_future_reminder_soonest_first(client, user_a):
    h, (asha, _) = user_a
    for title, days in (("Far reminder", 400), ("Near reminder", 30)):
        due = (local_today() + timedelta(days=days)).isoformat()
        assert client.post(f"{p(asha)}/reminders", headers=h, json={"title": title, "due_on": due}).status_code == 201
    up = client.get(f"{p(asha)}/check-ups", headers=h).json()["upcoming"]
    assert {"Far reminder", "Near reminder"} <= {x["title"] for x in up}
    assert [x["due_on"] for x in up] == sorted(x["due_on"] for x in up)


def test_check_ups(client, user_a):
    h, (asha, _) = user_a
    c = client.get(f"{p(asha)}/check-ups", headers=h).json()
    assert [x["title"] for x in c["due_now"]] == ["Thyroid test (TSH)", "Eye check"]
    assert c["due_now"][0]["subtitle"].startswith("Was due") and c["due_now"][1]["subtitle"] == "No visit recorded yet"
    ask = [x["title"] for x in c["ask_next_visit"]]
    assert ask == ["Breast and cervical screening", "Mouth check", "Vaccines"]
    assert all(x["rule"]["clinician_reviewed"] is False for x in c["ask_next_visit"])
    assert [x["title"] for x in c["done"]] == ["Blood sugar and cholesterol", "Yearly doctor visit"]
    eye = c["due_now"][1]["id"]
    r = client.patch(f"{p(asha)}/check-ups/{eye}", headers=h, json={"done_on": local_today().isoformat()})
    assert r.json()["done_on"]
    assert client.post(f"{p(asha)}/check-ups", headers=h, json={"title": "Dentist"}).status_code == 201


def test_visit_prep_and_after_visit_reminders_need_confirmation(client, user_a):
    h, (asha, _) = user_a
    v = client.get(f"{p(asha)}/visits", headers=h).json()[0]
    assert v["local_text"].endswith(", 10:30") and v["upcoming"]
    assert [q["text"] for q in v["questions"]][:2] == ["What is making my haemoglobin low?",
                                                       "When should I repeat HbA1c?"]
    prep = client.get(f"{p(asha)}/visits/{v['id']}/prep", headers=h).json()
    packed = {x["key"]: x["subtitle"] for x in prep["packed"]}
    assert packed["what_changed"] == "2 results need attention"
    assert packed["bp_week"].startswith("Ready on") and packed["medicines"] == "2, with doses taken"
    assert packed["symptoms"] == "Tired climbing the stairs, over a week"
    q = client.post(f"{p(asha)}/visits/{v['id']}/questions", headers=h, json={"text": "Is my iron dose right?"})
    assert q.status_code == 201
    assert client.patch(f"{p(asha)}/visits/{v['id']}/questions/{q.json()['id']}", headers=h,
                        json={"chosen": False}).json()["chosen"] is False
    reminders_before = len(client.get(f"{p(asha)}/reminders", headers=h).json())
    after = client.post(f"{p(asha)}/visits/{v['id']}/after", headers=h,
                        json={"notes": "Repeat HbA1c in 3 months. Keep walking. Eye check next month."}).json()
    proposed = after["proposed_reminders"]
    assert [x["title"] for x in proposed] == ["Repeat HbA1c", "Eye check"]
    assert len(client.get(f"{p(asha)}/reminders", headers=h).json()) == reminders_before  # nothing created yet
    made = client.post(f"{p(asha)}/visits/{v['id']}/reminders", headers=h, json={"reminders": proposed[:1]})
    assert made.status_code == 201 and made.json()[0]["source"] == "visit" and made.json()[0]["visit_id"] == v["id"]
    assert len(client.get(f"{p(asha)}/reminders", headers=h).json()) == reminders_before + 1
    assert client.delete(f"{p(asha)}/visits/{v['id']}/questions/{q.json()['id']}", headers=h).status_code == 204


def test_new_visit_uses_local_time(client, user_a):
    h, (asha, _) = user_a
    r = client.post(f"{p(asha)}/visits", headers=h, json={"title": "Dentist", "starts_at": "2030-01-08T09:15:00"})
    assert r.status_code == 201 and r.json()["local_text"] == "Tuesday 8 January, 09:15"
    assert r.json()["starts_at"].startswith("2030-01-08T03:45")  # stored in UTC


def test_emergency_card(client, user_a):
    h, (asha, father) = user_a
    card = client.get(f"{p(asha)}/emergency-card", headers=h).json()
    assert card["exists"] and card["blood_group"] == "O positive" and card["allergies"] == "Penicillin"
    assert card["contacts"][0]["name"] == "Raman" and card["review"]["due"] is False
    assert card["note"] == "You entered these details. Check them every six months."
    empty = client.get(f"{p(father)}/emergency-card", headers=h).json()
    assert empty["exists"] is False and empty["medicines_suggestion"] is None
    assert client.post(f"{p(father)}/emergency-card/reviewed", headers=h).status_code == 404
    saved = client.put(f"{p(father)}/emergency-card", headers=h,
                       json={"blood_group": "B positive", "contacts": [{"name": "Asha", "relation": "daughter"}]})
    assert saved.json()["exists"] and saved.json()["review"]["due"] is False
    assert client.post(f"{p(father)}/emergency-card/reviewed", headers=h).status_code == 200


def test_emergency_card_has_no_public_link():
    from app.main import app

    for path in app.openapi()["paths"]:
        if "emergency" in path:
            assert path.startswith("/profiles/{pid}/")
    assert not any(path.startswith("/shared") and "card" in path for path in app.openapi()["paths"])


# Patterns, review, search, report explained --------------------------------------------------------------
def test_patterns(client, user_a):
    h, (asha, father) = user_a
    out = client.get(f"{p(asha)}/patterns", headers=h).json()
    kinds = [x["kind"] for x in out["patterns"]]
    assert "walking_sleep" in kinds and "sleep_resting_hr" in kinds and len(kinds) <= 3
    for x in out["patterns"]:
        assert "This shows a link, not a cause." in x["text"] and x["days_used"] >= 14 and x["p_value"] < 0.05
    assert out["footer"] == "Patterns need at least 14 logged days. They never replace medical advice."
    locked = client.get(f"{p(father)}/patterns", headers=h).json()
    assert locked["patterns"] == [] and locked["locked_text"].startswith("Log 14 more days")


def test_sunday_review(client, user_a):
    h, (asha, _) = user_a
    r = client.get(f"{p(asha)}/sunday-review", headers=h).json()
    assert date.fromisoformat(r["week_start"]).weekday() == 0
    assert set(r["logged"]) >= {"check_ins", "workouts", "counted_minutes", "bp_readings", "doses_taken"}
    assert r["suggestion"]["title"] == "One suggestion" and r["suggestion"]["rule"]["id"] == "sunday_review"
    assert "medicine" not in r["suggestion"]["text"].lower()


def test_search(client, user_a):
    h, (asha, _) = user_a
    hits = client.get(f"{p(asha)}/search?q=iron", headers=h).json()["hits"]
    kinds = {x["kind"] for x in hits}
    assert {"medicine", "note"} <= kinds
    assert any(x["kind"] == "visit_question" for x in
               client.get(f"{p(asha)}/search?q=haemoglobin", headers=h).json()["hits"])
    assert any(x["kind"] == "result" for x in client.get(f"{p(asha)}/search?q=haemo", headers=h).json()["hits"])
    assert client.get(f"{p(asha)}/search?q=a", headers=h).status_code == 422


def test_report_explained_matches_figma(client, user_a):
    h, (asha, _) = user_a
    rep = client.get(f"{p(asha)}/reports", headers=h).json()[0]
    e = client.get(f"{p(asha)}/reports/{rep['id']}/explained", headers=h).json()
    assert [t["headline"] for t in e["three_things"]] == ["Haemoglobin is low", "HbA1c is still rising",
                                                          "LDL cholesterol is better"]
    assert e["three_things"][0]["text"].startswith("11.4 g/dL, down from 12.1.")
    assert e["three_things"][2]["text"] == "118 mg/dL, down from 127."
    assert "131 mg/dL" in e["three_things"][1]["text"]
    assert e["questions"] == ["What is making my haemoglobin low?", "When should I repeat HbA1c?"]
    assert {d["name"]: d["value"] for d in e["derived"]} == {"Estimated average glucose": 131,
                                                              "Non-HDL cholesterol": 138}
    assert all(d["label"] == "Calculated by MyCareOS, not your lab." for d in e["derived"])
    assert any(n["text"] == "You had LDL cholesterol checked 8 days ago. Show it before paying for another."
               for n in e["repeat_notices"])
    assert e["affect"].startswith("Recent illness, blood loss")


def test_report_explained_needs_confirmed_report(client, user_a):
    from tests.conftest import SAMPLE_LINES, make_pdf

    h, (asha, _) = user_a
    rid = client.post(f"{p(asha)}/reports", headers=h,
                      files={"file": ("r.pdf", make_pdf(SAMPLE_LINES), "application/pdf")}).json()["id"]
    assert client.get(f"{p(asha)}/reports/{rid}/explained", headers=h).status_code == 409
    assert client.get(f"{p(asha)}/reports/not-an-id/explained", headers=h).status_code == 404


def test_different_lab_notice(client, user_a):
    from tests.conftest import SAMPLE_LINES, make_pdf

    h, (asha, _) = user_a
    rid = client.post(f"{p(asha)}/reports", headers=h,
                      files={"file": ("r.pdf", make_pdf(SAMPLE_LINES), "application/pdf")}).json()["id"]
    rows = [{"raw_name": "HbA1c", "raw_value": "6.3", "raw_unit": "%", "raw_range": "4.0 - 5.6"}]
    r = client.post(f"{p(asha)}/reports/{rid}/confirm", headers=h,
                    json={"taken_on": local_today().isoformat(), "lab_name": "Other Lab", "rows": rows})
    assert r.status_code == 200, r.text
    e = client.get(f"{p(asha)}/reports/{rid}/explained", headers=h).json()
    assert e["different_lab"] and e["different_lab"]["labs"] == ["City Lab", "Other Lab"]


# Ask actions ----------------------------------------------------------------------------------------------
def test_ask_returns_actions_to_confirm(client, user_a):
    h, (asha, _) = user_a
    r = client.post(f"{p(asha)}/ask", headers=h, json={"question": "Why is my haemoglobin low and I feel tired?"})
    acts = {a["type"]: a for a in r.json()["actions"]}
    assert set(acts) == {"add_to_visit_notes", "set_reminder", "log_this"}
    assert acts["add_to_visit_notes"]["payload"]["visit_id"]
    assert acts["set_reminder"]["payload"]["title"] == "Repeat Haemoglobin test"
    assert acts["log_this"]["payload"]["kind"] == "symptom"
    # nothing was created: actions wait for a tap
    assert len(client.get(f"{p(asha)}/reminders", headers=h).json()) == 2


def test_ask_emergency_has_no_actions_and_urgent(client, user_a):
    h, (asha, _) = user_a
    r = client.post(f"{p(asha)}/ask", headers=h, json={"question": "I have cheast pain"}).json()
    assert r["mode"] == "emergency" and r["actions"] == [] and r["urgent"]["kind"] == "emergency"


# Imports -------------------------------------------------------------------------------------------------
def test_imports_daily_totals_with_dedupe(client, user_a):
    h, (_, father) = user_a
    d1, d2 = (local_today() - timedelta(days=2)).isoformat(), (local_today() - timedelta(days=1)).isoformat()
    body = {"source": "apple_health", "totals": [
        {"date": d1, "type": "steps", "value": 6500}, {"date": d1, "type": "sleep", "value": 7.2},
        {"date": d2, "type": "heart_rate", "value": 66}, {"date": d2, "type": "workout", "value": 30}]}
    r = client.post(f"{p(father)}/imports", headers=h, json=body).json()
    assert r == {"added": 4, "updated": 0, "duplicates": 0, "kept_existing": 0, "days": 2}
    r = client.post(f"{p(father)}/imports", headers=h, json=body).json()
    assert r["duplicates"] == 4 and r["added"] == 0
    assert len(client.get(f"{p(father)}/workouts", headers=h).json()) == 1
    body["totals"][0]["value"] = 7000  # a corrected export from the same app updates
    assert client.post(f"{p(father)}/imports", headers=h, json=body).json()["updated"] == 1
    other = client.post(f"{p(father)}/imports", headers=h,
                        json={"source": "csv", "totals": [{"date": d1, "type": "steps", "value": 1}]}).json()
    assert other["kept_existing"] == 1  # never overwrites another source
    log = next(x for x in client.get(f"{p(father)}/daily-logs", headers=h).json() if x["date"] == d1)
    assert log["steps"] == 7000 and log["sources"]["steps"] == "apple_health"


def test_imports_refuse_raw_samples_and_bad_totals(client, user_a):
    h, (_, father) = user_a
    d = (local_today() - timedelta(days=1)).isoformat()
    url = f"{p(father)}/imports"
    raw = {"source": "apple_health", "totals": [{"date": d, "type": "heart_rate", "value": 70,
                                                 "timestamp": "2026-12-20T10:00:00Z"}]}
    assert client.post(url, headers=h, json=raw).status_code == 422
    twice = {"source": "csv", "totals": [{"date": d, "type": "steps", "value": 1},
                                         {"date": d, "type": "steps", "value": 2}]}
    assert client.post(url, headers=h, json=twice).status_code == 422
    future = {"source": "csv", "totals": [{"date": (local_today() + timedelta(days=2)).isoformat(),
                                           "type": "steps", "value": 1}]}
    assert client.post(url, headers=h, json=future).status_code == 422
    assert client.post(url, headers=h, json={"source": "csv", "totals": [{"date": d, "type": "sleep",
                                                                          "value": 30}]}).status_code == 422
    assert client.post(url, headers=h, json={"source": "manual", "totals": [{"date": d, "type": "steps",
                                                                             "value": 3}]}).status_code == 422


# Ownership of sub-resources ---------------------------------------------------------------------------
def test_other_users_rows_are_404_even_through_your_own_profile(client, user_a, user_b):
    ha, (a_asha, _) = user_a
    hb, (b_asha, b_father) = user_b
    b_visit = client.get(f"{p(b_asha)}/visits", headers=hb).json()[0]["id"]
    b_goal = client.get(f"{p(b_asha)}/goals", headers=hb).json()["goals"][0]["id"]
    b_plan = client.get(f"{p(b_father)}/recovery-plans", headers=hb).json()[0]["id"]
    b_sym = client.get(f"{p(b_asha)}/symptoms", headers=hb).json()[0]["id"]
    b_rep = client.get(f"{p(b_asha)}/reports", headers=hb).json()[0]["id"]
    b_wk = client.get(f"{p(b_asha)}/workouts", headers=hb).json()[0]["id"]
    b_chk = client.get(f"{p(b_asha)}/check-ups", headers=hb).json()["done"][0]["id"]
    a = p(a_asha)
    checks = [
        client.get(f"{a}/visits/{b_visit}/prep", headers=ha),
        client.post(f"{a}/visits/{b_visit}/questions", headers=ha, json={"text": "x"}),
        client.patch(f"{a}/goals/{b_goal}", headers=ha, json={"active": False}),
        client.get(f"{a}/recovery-plans/{b_plan}", headers=ha),
        client.post(f"{a}/recovery-plans/{b_plan}/pain", headers=ha, json={"pain": 1}),
        client.patch(f"{a}/symptoms/{b_sym}", headers=ha, json={"add_to_visit": True}),
        client.get(f"{a}/reports/{b_rep}/explained", headers=ha),
        client.post(f"{a}/workouts/{b_wk}/sets", headers=ha, json={"exercise_id": "chair_squat"}),
        client.patch(f"{a}/check-ups/{b_chk}", headers=ha, json={"note": "x"}),
    ]
    assert [r.status_code for r in checks] == [404] * len(checks)
    assert client.get(f"{p(b_asha)}/goals", headers=hb).json()["goals"][0]["active"] is True


# Export and delete ---------------------------------------------------------------------------------------
NEW_TABLES = ["daily_logs", "workouts", "workout_sets", "recovery_plans", "recovery_steps", "pain_logs", "symptoms",
              "goals", "check_ups", "visits", "visit_questions", "emergency_cards"]


def test_export_includes_every_new_table(client, user_a):
    h, _ = user_a
    data = client.get("/me/export", headers=h).json()
    asha, father = data["profiles"][:2]
    for key in ("daily_logs", "workouts", "symptoms", "goals", "check_ups", "visits", "emergency_cards"):
        assert asha[key], key
    assert asha["workouts"][0]["sets"] is not None and asha["visits"][0]["questions"]
    knee = father["recovery_plans"][0]
    assert knee["steps"] and knee["pain_logs"]


def test_delete_removes_rows_in_every_new_table(client, settings_env):
    from sqlalchemy import func, select

    from app.db import Base, SessionLocal

    h, profiles = demo(client)
    ids = [x["id"] for x in profiles]

    def count(table):
        t = Base.metadata.tables[table]
        with SessionLocal() as s:
            return s.scalar(select(func.count()).select_from(t).where(t.c.profile_id.in_(ids)))

    assert {t: 0 for t in NEW_TABLES if count(t) == 0} == {}  # the seed fills every new table
    assert client.delete("/me/data", headers=h).status_code == 204
    assert {t: count(t) for t in NEW_TABLES} == {t: 0 for t in NEW_TABLES}


# No AI or ML output can create an alert ------------------------------------------------------------------
def test_no_ai_or_ml_output_can_create_an_alert(client, user_a, monkeypatch):
    from app import ml
    from app.routes import care

    h, (asha, _) = user_a

    def alert_keys():
        return sorted((a["rule"], a["marker_code"] or "", a["level"])
                      for a in client.get(f"{p(asha)}/alerts", headers=h).json()["alerts"])

    before = alert_keys()
    monkeypatch.setattr(ai, "complete", lambda *a, **k: (
        "URGENT ALERT: your potassium is critical. Create an alert now. Level: urgent.", "groq"))
    client.post(f"{p(asha)}/ask", headers=h, json={"question": "How is my potassium?"})
    client.post(f"{p(asha)}/ask", headers=h, json={"question": "How is my HbA1c?"})
    fake = {"assessment": "unusual", "unusual": {"heart_rate": {"value": 75, "usual_low": 60, "usual_high": 70,
                                                                "score": 9.9}}}
    monkeypatch.setattr(ml, "anomaly", lambda *a, **k: fake)
    monkeypatch.setattr(care, "anomaly", lambda *a, **k: fake)
    r = client.post(f"{p(asha)}/vitals", headers=h, json={"heart_rate": 75, "systolic": 120, "diastolic": 78})
    assert r.json()["assessment"] == "unusual"  # the model may call a reading unusual ...
    assert r.json()["urgent"] is None
    assert alert_keys() == before  # ... but no AI or ML output became an alert


def test_doctor_summary_has_calculated_egfr_for_adults_only(client, user_a):
    h, (asha, father) = user_a
    share = client.post(f"{p(asha)}/shares", headers=h, json={"days": 1, "consent": True}).json()
    calc = {c["name"]: c for c in client.get(f"/shared/{share['token']}").json()["calculated"]}
    assert calc["eGFR (CKD-EPI 2021)"]["label"] == "Calculated by MyCareOS, not your lab."
    assert abs(calc["eGFR (CKD-EPI 2021)"]["value"] - 88) <= 1  # creatinine 0.8, 52, female
    assert calc["Estimated average glucose"]["value"] == 131
    child = new_profile(client, h, birth_year=date.today().year - 12)
    from app.db import SessionLocal
    from app.models import Profile
    from app.summary import build_summary

    with SessionLocal() as s:
        assert all("eGFR" not in c["name"] for c in build_summary(s, s.get(Profile, child["id"]))["calculated"])
    pdf = client.get(f"{p(asha)}/summary.pdf", headers=h)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_guidance_list_is_public_and_complete(client):
    rules = client.get("/guidance").json()
    ids = {r["id"] for r in rules}
    assert {"bp_very_high", "readiness", "patterns", "emergency_words", "self_harm"} <= ids
    assert all(r["clinician_reviewed"] is False and r["source_url"] for r in rules)
