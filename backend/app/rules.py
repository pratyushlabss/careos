"""Alerts. The only source of alerts: confirmed results, vitals thresholds and reminders.
Each alert's `rule` is a rule id in app/guidance.py, and `guidance` carries its reason and source.
No AI or ML output is read here.

urgent    a result outside its critical limits taken within 30 days; BP >= 180 systolic or
          >= 120 diastolic; SpO2 < 90 (latest reading within 7 days)
attention latest result out of range; overdue reminder
watch     latest result borderline and moving in the bad direction since the previous result
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .catalog import MARKERS
from .guidance import bp_urgent, ref, spo2_urgent
from .models import Profile, Reminder, Result, Vital, aware, now
from .services import by_marker, confirmed_results
from .standardise import fmt, is_critical

URGENT_TAIL = "If you feel unwell, call 112 (India) or 000 (Australia)."
CRITICAL_DAYS = 30
VITAL_DAYS = 7
LEVEL_ORDER = {"urgent": 0, "attention": 1, "watch": 2}


def _alert(level: str, rule: str, title: str, text: str, **extra) -> dict:
    if level == "urgent" and not text.endswith(URGENT_TAIL):
        text = f"{text} {URGENT_TAIL}"
    base = {"level": level, "rule": rule, "title": title, "text": text, "marker_code": None, "value": None,
            "unit": None, "report_id": None, "taken_on": None, "guidance": ref(rule)}
    return {**base, **extra}


def _worse(code: str, prev: Result, last: Result) -> bool:
    bad = MARKERS[code]["bad"]
    if bad == "high":
        return last.value > prev.value
    if bad == "low":
        return last.value < prev.value
    lo, hi = last.ref_low, last.ref_high
    mid = (lo + hi) / 2 if lo is not None and hi is not None else (lo if lo is not None else hi)
    return abs(last.value - mid) > abs(prev.value - mid)


def result_alerts(series: dict[str, list[Result]], today: date) -> list[dict]:
    out = []
    for code, rows in series.items():
        if code not in MARKERS or not rows:
            continue
        m, last = MARKERS[code], rows[-1]
        val = f"{fmt(code, last.value)} {last.unit}"
        extra = dict(marker_code=code, value=last.value, unit=last.unit, report_id=last.report_id,
                     taken_on=last.taken_on.isoformat())
        if is_critical(code, last.value) and (today - last.taken_on).days <= CRITICAL_DAYS:
            out.append(_alert("urgent", "critical_recent", f"{m['name']} {val} is far outside the usual range",
                              f"Your {m['name']} result of {val} is beyond the level labs treat as critical. "
                              "Contact your doctor today.", **extra))
        elif last.status == "out_of_range":
            out.append(_alert("attention", "out_of_range", f"{m['name']} {val} is out of range",
                              f"{last.rule} Discuss it with your doctor.", **extra))
        elif last.status == "borderline" and len(rows) >= 2 and _worse(code, rows[-2], last):
            out.append(_alert("watch", "borderline_worsening", f"{m['name']} {val} is borderline and moving the "
                              "wrong way", f"{last.rule} It has moved the wrong way since your last test "
                              f"({fmt(code, rows[-2].value)} {last.unit}).", **extra))
    return out


def _n(x: float | None) -> str:
    return "?" if x is None else f"{x:g}"


def vital_alerts(latest: Vital | None, at=None) -> list[dict]:
    if latest is None:
        return []
    at = at or now()
    if at - aware(latest.taken_at) > timedelta(days=VITAL_DAYS):
        return []
    out, when = [], aware(latest.taken_at).date().isoformat()
    sys_, dia = latest.systolic, latest.diastolic
    if bp_urgent(sys_, dia):
        bp = f"{_n(sys_)}/{_n(dia)}"
        out.append(_alert("urgent", "bp_very_high", f"Blood pressure {bp} is very high",
                          f"A blood pressure of {bp} mmHg is very high. Sit quietly for five minutes and "
                          "measure again.", value=sys_ if sys_ and sys_ >= 180 else dia, unit="mmHg", taken_on=when))
    if spo2_urgent(latest.spo2):
        out.append(_alert("urgent", "spo2_low", f"Oxygen level {latest.spo2:g}% is low",
                          f"An oxygen level of {latest.spo2:g}% is low. Check the reading again while resting.",
                          value=latest.spo2, unit="%", taken_on=when))
    return out


def reminder_alerts(reminders: list[Reminder], today: date) -> list[dict]:
    return [_alert("attention", "reminder_overdue", f"{r.title} is overdue",
                   f"{r.title} was due on {r.due_on.strftime('%d %b %Y')}.", taken_on=r.due_on.isoformat())
            for r in reminders if r.done_at is None and r.due_on < today]


def sort_alerts(alerts: list[dict]) -> list[dict]:
    return sorted(alerts, key=lambda a: (LEVEL_ORDER[a["level"]], -(date.fromisoformat(a["taken_on"]).toordinal()
                                                                   if a["taken_on"] else 0)))


def alerts_for(db: Session, profile: Profile, today: date | None = None) -> list[dict]:
    today = today or date.today()
    series = by_marker(confirmed_results(db, profile.id))
    latest_vital = db.scalar(select(Vital).where(Vital.profile_id == profile.id)
                             .order_by(Vital.taken_at.desc()).limit(1))
    reminders = list(db.scalars(select(Reminder).where(Reminder.profile_id == profile.id)))
    return sort_alerts(result_alerts(series, today) + vital_alerts(latest_vital) + reminder_alerts(reminders, today))
