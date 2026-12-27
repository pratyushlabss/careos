"""How closely a person's confirmed results match people who have a condition.

The models are trained and tested in ml/mycareos_ml.ipynb and saved as plain numbers in models/health_model.json, so
the same small reader works here and in the Edge Function (supabase/functions/api/scores.ts). Keep the two the same.
A score never creates an alert, and it is not a diagnosis.
"""

from __future__ import annotations

import json
import math
import struct
from datetime import date, datetime, timedelta
from functools import lru_cache
from pathlib import Path

from .catalog import MARKERS

RESULT_DAYS, PRESSURE_DAYS, MIN_RESULTS, MIN_AGE = 365, 90, 3, 20
NAMES = {"age": "Age", "systolic": "Blood pressure, upper number", "diastolic": "Blood pressure, lower number"}
NOTE = ("These scores compare results with a survey of US adults from 2013 to 2014. They are not a diagnosis, they do "
        "not say what will happen in future, and a clinician has not reviewed them yet.")
SAID = {"diabetes": "had been told by a doctor that they have diabetes",
        "heart_disease": "had been told by a doctor that they have heart disease",
        "high_blood_pressure": "had been told by a doctor that they have high blood pressure",
        "kidney_signs": "had signs of kidney trouble in their tests"}
REASONS = {"age": "Add a birth year to see these scores.",
           "sex": "These scores need female or male on the profile, because the survey only recorded those two.",
           "young": "These scores are only for adults of 20 or over.",
           "pregnant": "These scores are not made for pregnancy, when usual results change.",
           "few": "These scores need at least three confirmed results from the last 12 months."}


@lru_cache
def package() -> dict:
    return json.loads((Path(__file__).resolve().parent.parent / "models" / "health_model.json").read_text())


def _single(v: float) -> float:  # the forests were trained on 32-bit numbers
    return struct.unpack("f", struct.pack("f", v))[0]


def _walk(t: dict, x: list, single: bool) -> float:
    i, left, right, feature, limit = 0, t["l"], t["r"], t["f"], t["t"]
    while left[i] != -1:
        v = x[feature[i]]
        go = bool(t["m"][i]) if v is None else (_single(v) if single else v) <= limit[i]
        i = left[i] if go else right[i]
    return t["v"][i]


def _chance(z: float) -> float:
    return 1 / (1 + math.exp(-z))


def run(p: dict, x: list):
    kind = p["type"]
    if kind == "steps":
        for step in p["steps"]:
            x = run(step, x)
        return x
    if kind == "fill":
        return [p["values"][i] if v is None else v for i, v in enumerate(x)] + [float(x[i] is None) for i in p["flags"]]
    if kind == "scale":
        return [(v - m) / s for v, m, s in zip(x, p["mean"], p["scale"], strict=True)]
    if kind == "linear":
        z = p["start"] + sum(w * v for w, v in zip(p["weights"], x, strict=True))
        return _chance(z) if p["chance"] else z
    if kind == "forest":
        return sum(_walk(t, x, True) for t in p["trees"]) / len(p["trees"])
    if kind == "boost":
        return _chance(p["start"] + sum(_walk(t, x, False) for t in p["trees"]))
    return run(p["final"], [run(m, x) for m in p["models"]])


def scores(age: int | None, sex: str | None, pregnant: bool, values: dict[str, float],
           pressure: tuple[float | None, float | None] | None) -> dict:
    """values: the latest confirmed value of each test, in the app's standard unit."""
    known = {c for m in package()["conditions"].values() for c in m["inputs"]}
    used = {k: float(v) for k, v in values.items() if k in known and k in MARKERS}
    out = {"scores": [], "reason": None, "used": len(used), "pressure_used": bool(pressure), "note": NOTE,
           "made_on": package()["made_on"]}
    stop = ("age" if age is None else "young" if age < MIN_AGE else "pregnant" if pregnant
            else "sex" if sex not in ("female", "male") else "few" if len(used) < MIN_RESULTS else None)
    if stop:
        return {**out, "reason": {"code": stop, "text": REASONS[stop]}}
    person = {**used, "age": min(float(age), 80.0), "female": float(sex == "female")}  # the survey stops at 80
    if pressure:
        person["systolic"], person["diastolic"] = pressure
    for code, m in package()["conditions"].items():
        x = [person.get(c) for c in m["inputs"]]
        p = run(m["model"], x)
        moved = []
        for i, c in enumerate(m["inputs"]):
            if c != "female" and x[i] is not None:
                d = p - run(m["model"], [*x[:i], m["median"][c], *x[i + 1:]])
                if abs(d) >= 0.01:
                    moved.append((-abs(d), i, {"code": c, "name": NAMES.get(c) or MARKERS[c]["name"], "raises": d > 0}))
        out["scores"].append({
            "code": code, "title": m["title"], "said": SAID[code], "score": math.floor(100 * p + 0.5),
            "typical": math.floor(100 * m["typical"] + 0.5), "ask_doctor": p >= m["cut"],
            "why": [w for _, _, w in sorted(moved, key=lambda w: w[:2])[:3]], "mostly_age_sex": m["mostly_age_sex"],
            "finds": m["finds"], "clears": m["clears"]})
    return out


def recent(results: list, today: date) -> dict[str, float]:
    """The latest value of each test from the last 12 months. results: oldest first."""
    return {r.marker_code: r.value for r in results if r.taken_on >= today - timedelta(days=RESULT_DAYS)}


def pressure_since(now: datetime) -> datetime:
    return now - timedelta(days=PRESSURE_DAYS)
