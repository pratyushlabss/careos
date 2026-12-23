"""Every guidance rule: just below, at and above each limit."""

import ast
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from app import guidance as g

TODAY = date(2026, 12, 23)


# Every rule is data with a source -------------------------------------------------------------
def test_every_rule_has_reason_source_review_date_and_is_not_clinician_reviewed():
    assert len(g.RULES) >= 25
    for r in g.RULES.values():
        assert r.id and r.reason and r.source_name and r.source_url
        assert date.fromisoformat(r.review_date) > TODAY
        assert r.clinician_reviewed is False


def test_rules_and_guidance_never_import_ai_or_ml():
    app_dir = Path(__file__).resolve().parent.parent / "app"
    for name in ("guidance.py", "rules.py"):
        tree = ast.parse((app_dir / name).read_text())
        mods = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom):
                mods.add(node.module or "")
                mods.update(a.name for a in node.names)
            elif isinstance(node, ast.Import):
                mods.update(a.name for a in node.names)
        for banned in ("ai", "ml", "companion", "extraction", "httpx", "sklearn"):
            assert banned not in mods, (name, banned)


# Emergency words -------------------------------------------------------------------------------
@pytest.mark.parametrize("text,sign", [
    ("I have chest pain", "chest pain"),
    ("bad cheast pain since morning", "chest pain"),
    ("chest pian", "chest pain"),
    ("my chest is tight", "chest pain"),
    ("I can't breathe", "trouble breathing"),
    ("cant breath properly", "trouble breathing"),
    ("trouble brething at night", "trouble breathing"),
    ("shortness of breathe", "trouble breathing"),
    ("I fainted at work", "fainting"),
    ("i fanted", "fainting"),
    ("she passed out", "fainting"),
    ("face is drooping", "stroke signs"),
    ("slured speech", "stroke signs"),
    ("could this be a strok", "stroke signs"),
    ("severe bleeding from a cut", "severe bleeding"),
    ("heavy bleding", "severe bleeding"),
    ("severe allergic reaction to nuts", "severe allergy"),
    ("my throat is swelling", "severe allergy"),
    ("anaphalaxis", "severe allergy"),
])
def test_emergency_words_and_misspellings(text, sign):
    found = g.detect_emergency(text)
    assert found and found["kind"] == "emergency" and sign in found["matched"]


@pytest.mark.parametrize("text", ["I want to die", "i wanna die", "thinking about sucide", "I feel suicidal",
                                  "I want to kill my self", "I want to end my life", "self-harm", "self harm"])
def test_self_harm_words(text):
    found = g.detect_emergency(text)
    assert found and found["kind"] == "self_harm"
    u = g.urgent_response("self_harm")
    numbers = [c["number"] for c in u["calls"]]
    assert numbers[:2] == ["14416", "13 11 14"] and "112" in numbers and "000" in numbers


@pytest.mark.parametrize("text", ["Tired climbing the stairs", "I painted the fence", "sore knee after a walk",
                                  "headache, gone next day", "want to diet", "best gain this month",
                                  "breakfast was late", "", None])
def test_ordinary_words_are_not_emergencies(text):
    assert g.detect_emergency(text) is None


def test_urgent_response_has_calls_and_rule():
    u = g.urgent_response("emergency", ["chest pain"])
    assert u["title"] == "Call 112" and [c["number"] for c in u["calls"]][:2] == ["112", "000"]
    assert u["rule"]["id"] == "emergency_words" and u["rule"]["clinician_reviewed"] is False


def test_checkin_signs():
    assert g.checkin_urgent({"chest_pain": False, "fainting": False, "breathing": False}) is None
    for sign in ("chest_pain", "fainting", "breathing"):
        u = g.checkin_urgent({sign: True})
        assert u and u["kind"] == "emergency" and u["rule"]["id"] == "checkin_warning_signs"
    assert g.checkin_urgent({}, "I can't breathe")["kind"] == "emergency"
    assert g.checkin_urgent({"chest_pain": True}, "I want to die")["kind"] == "self_harm"


# Single readings ----------------------------------------------------------------------------------
@pytest.mark.parametrize("s,d,urgent", [(179, 100, False), (180, 100, True), (181, 100, True),
                                        (150, 119, False), (150, 120, True), (150, 121, True)])
def test_bp_urgent_limits(s, d, urgent):
    assert g.bp_urgent(s, d) is urgent
    assert (g.reading_urgent(s, d) is not None) is urgent


@pytest.mark.parametrize("spo2,urgent", [(89, True), (90, False), (91, False)])
def test_spo2_limit(spo2, urgent):
    assert g.spo2_urgent(spo2) is urgent


# Blood pressure week ------------------------------------------------------------------------------
def _bp_readings(start, n_after_day1, day1=4, sys_=130, dia=80):
    out = [{"date": start, "session": "morning", "systolic": 170, "diastolic": 100} for _ in range(day1)]
    for i in range(n_after_day1):
        d = start + timedelta(days=1 + i // 4)
        out.append({"date": d, "session": "morning" if i % 4 < 2 else "evening", "systolic": sys_, "diastolic": dia})
    return out


@pytest.mark.parametrize("n,has_avg", [(11, False), (12, True), (13, True)])
def test_bp_week_average_needs_12_after_day1(n, has_avg):
    start = TODAY - timedelta(days=6)
    s = g.bp_week_summary(_bp_readings(start, n), start, TODAY)
    assert (s["average"] is not None) is has_avg
    assert s["readings_after_day1"] == n
    if has_avg:  # day 1 (170/100) is left out
        assert s["average"] == {"systolic": 130, "diastolic": 80, "readings": n}
    else:
        assert s["needed"] == 12 - n


def test_bp_week_day_and_grid():
    start = TODAY - timedelta(days=3)
    s = g.bp_week_summary(_bp_readings(start, 10), start, TODAY)
    assert s["day"] == 4 and s["days"][0]["morning"] == 4 and s["ready_on"] == (start + timedelta(days=6)).isoformat()
    assert not s["complete"] and s["average"] is None
    assert g.bp_week_summary([], None, TODAY)["started"] is False
    assert g.bp_week_summary([], TODAY - timedelta(days=7), TODAY)["complete"] is True


# Readiness ----------------------------------------------------------------------------------------
HIST = [70, 71, 72, 72, 73, 74, 72]  # median 72


@pytest.mark.parametrize("sleep,points", [(5.9, 1), (6.0, 0), (6.1, 0)])
def test_readiness_sleep_limit(sleep, points):
    assert g.readiness(sleep, None, None, None, [])["points"] == points


@pytest.mark.parametrize("hr,points", [(81, 0), (82, 1), (83, 1)])
def test_readiness_resting_hr_limit(hr, points):
    assert g.readiness(None, None, None, hr, HIST)["points"] == points


@pytest.mark.parametrize("n,points", [(6, 0), (7, 1), (8, 1)])
def test_readiness_needs_7_heart_rate_readings(n, points):
    assert g.readiness(None, None, None, 90, [72] * n)["points"] == points


@pytest.mark.parametrize("args,level", [
    ((7, "no", "okay", 72), "as_planned"),
    ((5, "no", "okay", 72), "as_planned"),
    ((5, "very", "okay", 72), "go_lighter"),
    ((5, "very", "low", 72), "rest"),
    ((5, "very", "low", 90), "rest"),
])
def test_readiness_levels(args, level):
    r = g.readiness(*args, HIST)
    assert r["level"] == level
    assert "not medically validated" in r["disclaimer"]


def test_readiness_soreness_and_energy_values():
    assert g.readiness(None, "a_little", "okay", None, [])["points"] == 0
    assert g.readiness(None, "very", "high", None, [])["points"] == 1
    assert g.readiness(None, "no", "low", None, [])["points"] == 1


# Workout limits -----------------------------------------------------------------------------------
@pytest.mark.parametrize("age,mode", [(17, "none"), (18, "normal"), (19, "normal"), (None, "none")])
def test_workout_age_limit(age, mode):
    assert g.workout_limits(age)["mode"] == mode


@pytest.mark.parametrize("flag", ["pregnant", "heart_condition", "recent_surgery"])
def test_workout_screen_flags(flag):
    r = g.workout_limits(40, **{flag: True})
    assert r["mode"] == "none" and r["text"] == "Ask your clinician first."


def test_workout_light_only_and_stop_signs():
    for value, mode in [(11.9, "light"), (12.0, "normal"), (12.1, "normal"), (15.5, "normal"), (15.6, "light")]:
        r = g.workout_limits(52, haemoglobin_out=g.outside_range(value, 12.0, 15.5))
        assert r["mode"] == mode, value
        assert r["stop_signs"] == "Stop if you feel chest pain, dizziness or unusual breathlessness."
    for value, mode in [(3.4, "light"), (3.5, "normal"), (5.0, "normal"), (5.1, "normal"), (5.2, "light")]:
        assert g.workout_limits(52, potassium_out=g.outside_range(value, 3.5, 5.1))["mode"] == mode
    r = g.workout_limits(52, bp_alert_open=True)
    assert r["mode"] == "light" and r["text"] == "Ask your doctor before hard workouts."
    # the screen wins over light-only
    assert g.workout_limits(16, haemoglobin_out=True)["mode"] == "none"


# WHO activity -------------------------------------------------------------------------------------
def _w(minutes, intensity="moderate", kind="walk", d=TODAY):
    return {"date": d, "minutes": minutes, "intensity": intensity, "kind": kind}


@pytest.mark.parametrize("minutes,met", [(149, False), (150, True), (151, True)])
def test_who_moderate_target(minutes, met):
    assert g.weekly_activity([_w(minutes)])["met"] is met


@pytest.mark.parametrize("minutes,counted,met", [(74, 148, False), (75, 150, True), (76, 152, True)])
def test_vigorous_counts_double(minutes, counted, met):
    a = g.weekly_activity([_w(minutes, "vigorous")])
    assert a["counted_minutes"] == counted and a["met"] is met


def test_light_activity_not_counted_and_lower_target():
    assert g.weekly_activity([_w(200, "light")])["counted_minutes"] == 0
    a = g.weekly_activity([_w(95)], target_minutes=90)
    assert a["met"] and a["target_minutes"] == 90


@pytest.mark.parametrize("days,met", [(1, False), (2, True), (3, True)])
def test_strength_days(days, met):
    ws = [_w(20, kind="strength", d=TODAY - timedelta(days=i)) for i in range(days)]
    ws.append(_w(20, kind="strength", d=TODAY))  # same day twice counts once
    assert g.weekly_activity(ws)["strength_met"] is met


# Progression --------------------------------------------------------------------------------------
@pytest.mark.parametrize("effort,suggest", [(5, True), (6, True), (7, False)])
def test_progression_effort_limit(effort, suggest):
    s = [{"completed": True, "effort": effort, "reps": 10, "weight_kg": 6}] * 2
    assert (g.progression(s) is not None) is suggest


def test_progression_needs_two_completed_sessions_and_normal_mode():
    ok = {"completed": True, "effort": 5, "reps": 10, "weight_kg": None}
    assert g.progression([ok]) is None
    assert g.progression([{**ok, "completed": False}, ok]) is None
    assert g.progression([ok, ok])["suggest"] == {"reps": 12}
    assert g.progression([ok, ok], limits_mode="light") is None
    assert g.progression([{**ok, "weight_kg": 6}] * 2)["suggest"] == {"weight_kg": 7}


# Recovery -----------------------------------------------------------------------------------------
def _pain(*vals):
    return [(TODAY - timedelta(days=len(vals) - 1 - i), v) for i, v in enumerate(vals)]


@pytest.mark.parametrize("vals,call", [((4, 4, 4), False), ((4, 4, 5), False), ((4, 5, 6), True),
                                       ((3, 5, 4), False), ((7, 6, 6, 5, 4, 3), False)])
def test_recovery_pain_rising_two_days(vals, call):
    r = g.recovery_check(_pain(*vals), [], "Physio clinic", "+91 90000 00000")
    assert r["call_clinic"] is call
    if call:
        assert "+91 90000 00000" in r["text"] and r["title"] == "Call your clinic"


def test_recovery_warning_sign_and_trend():
    r = g.recovery_check(_pain(7, 6, 5), ["Your calf hurts"], None, None)
    assert r["call_clinic"] and "Your calf hurts" in r["text"] and r["pain_trend"] == "easing"
    assert "does not add, remove or change" in r["never_change"]


# Derived values -----------------------------------------------------------------------------------
def test_eag_non_hdl():
    assert g.eag(6.2)["value"] == 131 and g.eag(6.2)["label"] == "Calculated by MyCareOS, not your lab."
    assert g.eag(5.0)["value"] == 97
    assert g.non_hdl(192, 54)["value"] == 138


@pytest.mark.parametrize("scr,age,sex,expected", [(0.8, 52, "female", 88), (1.5, 79, "male", 46),
                                                  (0.7, 40, "female", 112), (0.9, 40, "male", 111)])
def test_egfr_ckd_epi_2021(scr, age, sex, expected):
    assert abs(g.egfr_ckd_epi_2021(scr, age, sex)["value"] - expected) <= 1


@pytest.mark.parametrize("age,ok", [(17, False), (18, True), (19, True), (None, False)])
def test_egfr_adults_only(age, ok):
    assert (g.egfr_ckd_epi_2021(0.9, age, "male") is not None) is ok


# Notices ------------------------------------------------------------------------------------------
@pytest.mark.parametrize("days,shown", [(29, True), (30, True), (31, False)])
def test_repeat_test_30_days(days, shown):
    n = g.repeat_test_notice("LDL", TODAY - timedelta(days=days), TODAY)
    assert (n is not None) is shown
    if n:
        assert "unnecessary" not in n["text"].lower() and "don't need" not in n["text"].lower()


def test_repeat_text_matches_figma():
    assert g.repeat_test_notice("LDL", TODAY - timedelta(days=8), TODAY)["text"] == \
        "You had LDL checked 8 days ago. Show it before paying for another."


def test_different_lab_notice():
    assert g.different_lab_notice("City Lab", "city lab ") is None
    assert g.different_lab_notice("City Lab", "Other Lab")["labs"] == ["City Lab", "Other Lab"]
    assert g.different_lab_notice(None, "Other Lab") is None


@pytest.mark.parametrize("days,shown", [(7, False), (8, True), (9, True)])
def test_symptom_lasting_over_a_week(days, shown):
    n = g.symptom_notice("tiredness", TODAY - timedelta(days=days), TODAY, ["haemoglobin"])
    assert (n is not None) is shown
    if n:
        assert n["text"] == "Tiredness has lasted over a week and your haemoglobin is low."


@pytest.mark.parametrize("days,due", [(181, False), (182, True), (183, True)])
def test_emergency_card_six_months(days, due):
    reviewed = datetime.combine(TODAY - timedelta(days=days), datetime.min.time(), UTC)
    assert g.emergency_card_review(reviewed, TODAY)["due"] is due


# Check-ups ----------------------------------------------------------------------------------------
@pytest.mark.parametrize("age,programme", [(30, False), (31, True), (None, False)])
def test_programme_checkups_over_30(age, programme):
    titles = [c["title"] for c in g.programme_checkups(age, "female", False, False)]
    assert ("Mouth check" in titles) is programme and "Vaccines" in titles


def test_programme_checkups_by_sex_and_recent_tests():
    f = [c["title"] for c in g.programme_checkups(52, "female", True, True)]
    assert f == ["Breast and cervical screening", "Mouth check", "Vaccines"]
    m = [c["title"] for c in g.programme_checkups(52, "male", False, False)]
    assert "Breast and cervical screening" not in m and "Blood pressure check" in m
    for c in g.programme_checkups(52, "female", False, False):
        assert "every" not in c["subtitle"].lower() and "year" not in c["subtitle"].lower()


# Report explained ---------------------------------------------------------------------------------
def test_report_explained_order_and_questions():
    items = [
        dict(code="ldl", name="LDL cholesterol", value=118, value_text="118 mg/dL", unit="mg/dL",
             status="in_range", ref_low=None, ref_high=130, bad="high", about="", prev_value=127,
             prev_text="127", prev_status="in_range", rising=False, min_change=15),
        dict(code="hba1c", name="HbA1c", value=6.2, value_text="6.2%", unit="%", status="borderline",
             ref_low=4.0, ref_high=5.6, bad="high", about="", prev_value=5.9, prev_text="5.9",
             prev_status="borderline", rising=True, min_change=0.3,
             extra="That is an average sugar of about 131 mg/dL."),
        dict(code="haemoglobin", name="Haemoglobin", value=11.4, value_text="11.4 g/dL", unit="g/dL",
             status="out_of_range", ref_low=12.0, ref_high=15.5, bad="both", about="It carries oxygen.",
             prev_value=12.1, prev_text="12.1", prev_status="in_range", rising=False, min_change=0.8),
    ]
    r = g.report_explained(items)
    heads = [(t["kind"], t["headline"]) for t in r["three_things"]]
    assert heads == [("most_serious", "Haemoglobin is low"), ("biggest_change", "HbA1c is still rising"),
                     ("best_news", "LDL cholesterol is better")]
    assert r["three_things"][0]["text"].startswith("11.4 g/dL, down from 12.1.")
    assert r["questions"] == ["What is making my haemoglobin low?", "When should I repeat HbA1c?"]
    assert r["affect"].startswith("Recent illness, blood loss")


# Patterns -----------------------------------------------------------------------------------------
def _days(n, walked_sleep=6.8, other_sleep=6.1):
    out = []
    for i in range(n):
        walked = i % 2 == 0
        out.append({"date": TODAY - timedelta(days=i), "walked": walked,
                    "sleep_after": (walked_sleep if walked else other_sleep) + (i % 3) * 0.05,
                    "sleep_hours": None, "resting_hr": None})
    return out


@pytest.mark.parametrize("n,found", [(13, False), (14, True), (15, True)])
def test_patterns_need_14_days(n, found):
    p = g.find_patterns(_days(n))
    assert bool(p["patterns"]) is found
    if found:
        pat = p["patterns"][0]
        assert pat["kind"] == "walking_sleep" and pat["days_used"] == n
        assert "This shows a link, not a cause." in pat["text"]
        assert f"From {n} days you logged." in pat["text"]


def test_patterns_need_5_per_group():
    def days_with(walked_days):
        days = _days(20)
        for i, d in enumerate(days):
            d["walked"] = i < walked_days
            d["sleep_after"] = (6.8 if d["walked"] else 6.1) + (i % 3) * 0.05
        return days

    assert not g.find_patterns(days_with(4))["patterns"]
    assert g.find_patterns(days_with(5))["patterns"]
    assert g.find_patterns(days_with(6))["patterns"]


def test_patterns_need_a_real_difference():
    assert not g.find_patterns(_days(20, 6.5, 6.5))["patterns"]


def test_patterns_missed_doses_and_never_medicines_vs_results():
    doses = []
    for i in range(14):
        d = TODAY - timedelta(days=i)
        doses.append({"date": d, "slot": "morning", "taken": True})
        doses.append({"date": d, "slot": "evening", "taken": i % 3 != 0 and i > 4})
    p = g.find_patterns([], doses)["patterns"]
    assert p and p[0]["kind"] == "time_of_day_missed_doses" and p[0]["title"] == "You miss evening doses most"
    assert set(g.PATTERN_KINDS) == {"walking_sleep", "sleep_resting_hr", "time_of_day_missed_doses"}


def test_patterns_max_three():
    assert g.PATTERN_MAX == 3


def test_permutation_p_is_deterministic():
    assert g.permutation_p([1, 2, 3, 4, 5], [1, 2, 3, 4, 5]) > 0.5
    assert g.permutation_p([10] * 6, [1] * 6) < 0.05
