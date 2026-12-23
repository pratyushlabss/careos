"""Indian Diabetes Risk Score (IDRS). Screening, not diagnosis."""

from __future__ import annotations

NOTE = ("This is a screening score, not a diagnosis. A high score means it is worth asking your doctor "
        "about a blood sugar test.")
ACTIVITY = {"both": 0, "either": 20, "neither": 30}


def idrs(age: int, sex: str | None, waist_cm: float, activity: str, parents_with_diabetes: int) -> dict:
    age_pts = 0 if age < 35 else 20 if age < 50 else 30
    if sex == "male":
        waist_pts = 0 if waist_cm < 90 else 10 if waist_cm < 100 else 20
    else:  # women's limits are lower; used for "other" too so the score is never under-called
        waist_pts = 0 if waist_cm < 80 else 10 if waist_cm < 90 else 20
    act_pts = ACTIVITY[activity]
    fam_pts = {0: 0, 1: 10, 2: 20}[parents_with_diabetes]
    score = age_pts + waist_pts + act_pts + fam_pts
    band = "low" if score < 30 else "moderate" if score < 60 else "high"
    return {"score": score, "band": band,
            "points": {"age": age_pts, "waist": waist_pts, "activity": act_pts, "family_history": fam_pts},
            "note": NOTE}
