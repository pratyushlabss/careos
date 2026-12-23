"""Every alert boundary."""

from datetime import UTC, date, datetime, timedelta

import pytest

from app.models import Reminder, Result, Vital
from app.rules import URGENT_TAIL, reminder_alerts, result_alerts, vital_alerts
from app.standardise import grade

TODAY = date(2026, 6, 1)


def res(code, value, days_ago=0, sex="female", rid="r1"):
    status, rule, lo, hi = grade(code, value, sex)
    return Result(
        marker_code=code,
        value=value,
        unit="u",
        status=status,
        rule=rule,
        ref_low=lo,
        ref_high=hi,
        taken_on=TODAY - timedelta(days=days_ago),
        report_id=rid,
    )


def levels(series):
    return [(a["level"], a["rule"]) for a in result_alerts(series, TODAY)]


@pytest.mark.parametrize("days,level", [(0, "urgent"), (30, "urgent"), (31, "attention")])
def test_critical_within_30_days_is_urgent(days, level):
    a = result_alerts({"potassium": [res("potassium", 6.8, days)]}, TODAY)
    assert a[0]["level"] == level
    if level == "urgent":
        assert a[0]["text"].endswith(URGENT_TAIL) and a[0]["report_id"] == "r1"


def test_critical_limit_itself_is_not_urgent():
    assert levels({"potassium": [res("potassium", 6.5)]}) == [("attention", "out_of_range")]
    assert levels({"potassium": [res("potassium", 6.51)]}) == [("urgent", "critical_recent")]
    assert levels({"potassium": [res("potassium", 2.49)]}) == [("urgent", "critical_recent")]


def test_out_of_range_is_attention_and_in_range_is_quiet():
    assert levels({"hba1c": [res("hba1c", 6.5)]}) == [("attention", "out_of_range")]
    assert levels({"hba1c": [res("hba1c", 5.6)]}) == []


def test_borderline_watch_only_when_worsening():
    assert levels({"hba1c": [res("hba1c", 5.9, 100), res("hba1c", 6.2)]}) == [("watch", "borderline_worsening")]
    assert levels({"hba1c": [res("hba1c", 6.3, 100), res("hba1c", 6.2)]}) == []
    assert levels({"hba1c": [res("hba1c", 6.2, 100), res("hba1c", 6.2)]}) == []
    assert levels({"hba1c": [res("hba1c", 6.2)]}) == []  # no history: no direction


def test_borderline_low_marker_worsening():
    # vitamin D: bad direction is low; borderline 20-29.9
    assert levels({"vitamin_d": [res("vitamin_d", 28, 100), res("vitamin_d", 24)]}) == [
        ("watch", "borderline_worsening")
    ]
    assert levels({"vitamin_d": [res("vitamin_d", 22, 100), res("vitamin_d", 24)]}) == []


def test_borderline_two_sided_marker_uses_distance_from_middle():
    assert levels({"potassium": [res("potassium", 5.15, 100), res("potassium", 5.2)]})[0][0] == "watch"
    assert levels({"potassium": [res("potassium", 5.25, 100), res("potassium", 5.2)]}) == []


def V(**kw):
    return Vital(taken_at=datetime.now(UTC), **kw)


@pytest.mark.parametrize(
    "kw,urgent",
    [
        ({"systolic": 180, "diastolic": 100}, True),
        ({"systolic": 179, "diastolic": 100}, False),
        ({"systolic": 150, "diastolic": 120}, True),
        ({"systolic": 150, "diastolic": 119}, False),
        ({"spo2": 89.9}, True),
        ({"spo2": 90}, False),
    ],
)
def test_vital_thresholds(kw, urgent):
    a = vital_alerts(V(**kw))
    assert bool(a) == urgent
    if urgent:
        assert a[0]["level"] == "urgent" and a[0]["text"].endswith(URGENT_TAIL)


def test_old_vitals_do_not_alert():
    v = Vital(taken_at=datetime.now(UTC) - timedelta(days=8), systolic=200, diastolic=130)
    assert vital_alerts(v) == []


def test_overdue_reminder_boundary():
    due_today = Reminder(title="Test", due_on=TODAY)
    overdue = Reminder(title="Repeat HbA1c", due_on=TODAY - timedelta(days=1))
    done = Reminder(title="Done", due_on=TODAY - timedelta(days=5), done_at=datetime.now(UTC))
    a = reminder_alerts([due_today, overdue, done], TODAY)
    assert [(x["level"], x["rule"], x["title"]) for x in a] == [
        ("attention", "reminder_overdue", "Repeat HbA1c is overdue")
    ]
