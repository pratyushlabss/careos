"""Writes the data the Supabase Edge Function shares with the Python code, so both use the same rules.

    cd backend && .venv/bin/python ../scripts/export_edge_data.py          # after changing a rule, test or model
    cd backend && .venv/bin/python ../scripts/export_edge_data.py --check  # fails if the files are out of date

data.json:       health rules and their texts, emergency words, limits, the test catalogue, exercises, demo data
normaliser.json: the trained test-name model, as whole numbers and a scale
health_model.json: the condition models from ml/mycareos_ml.ipynb, unchanged
"""

import base64
import json
import sys
from dataclasses import asdict
from pathlib import Path

import joblib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app import catalog, companion, exercises, extraction, guidance, idrs, ml, rules, scores, seed, standardise  # noqa: E402

OUT = ROOT / "supabase" / "functions" / "api"


def data() -> dict:
    g = guidance
    return {
        "RULES": {k: asdict(r) for k, r in g.RULES.items()},
        "CALLS_EMERGENCY": g.CALLS_EMERGENCY, "CALLS_CRISIS": g.CALLS_CRISIS,
        "EMERGENCY_PHRASES": g._EMERGENCY_PHRASES, "EMERGENCY_WORDS": g._EMERGENCY_WORDS,
        "SELF_HARM_PHRASES": g._SELF_HARM_PHRASES, "SELF_HARM_WORDS": g._SELF_HARM_WORDS,
        "CHECKIN_SIGNS": g.CHECKIN_SIGNS, "SYMPTOM_MARKERS": g.SYMPTOM_MARKERS,
        "QUESTION_TEMPLATES": g.QUESTION_TEMPLATES, "NOT_A_DIAGNOSIS": g.NOT_A_DIAGNOSIS, "CALCULATED": g.CALCULATED,
        "LIMITS": {k: getattr(g, k) for k in (
            "BP_URGENT_SYSTOLIC", "BP_URGENT_DIASTOLIC", "SPO2_URGENT_BELOW", "BP_WEEK_DAYS", "BP_WEEK_MIN_READINGS",
            "READINESS_SLEEP_BELOW", "READINESS_HR_ABOVE", "READINESS_HR_MIN_READINGS", "WHO_MIN", "WHO_MAX",
            "WHO_STRENGTH_DAYS", "COMFORTABLE_EFFORT", "REPEAT_DAYS", "PATTERN_MIN_DAYS", "PATTERN_MIN_GROUP",
            "PATTERN_P", "PATTERN_MAX")} | {"CRITICAL_DAYS": rules.CRITICAL_DAYS, "VITAL_DAYS": rules.VITAL_DAYS,
                                            "CONFIDENT": standardise.CONFIDENT, "MAX_ROWS": extraction.MAX_ROWS},
        "URGENT_TAIL": rules.URGENT_TAIL, "MARKERS": catalog.MARKERS, "AREAS": catalog.AREAS,
        "EXERCISES": exercises.EXERCISES, "ANOMALY": ml.anomaly_params(), "TREND": ml.trend_params(),
        "SCORES": {"NOTE": scores.NOTE, "SAID": scores.SAID, "REASONS": scores.REASONS, "NAMES": scores.NAMES,
                   "RESULT_DAYS": scores.RESULT_DAYS, "PRESSURE_DAYS": scores.PRESSURE_DAYS,
                   "MIN_RESULTS": scores.MIN_RESULTS, "MIN_AGE": scores.MIN_AGE},
        "IDRS_NOTE": idrs.NOTE, "IDRS_ACTIVITY": idrs.ACTIVITY,
        "ASK": {"MEDICINE": companion.MEDICINE, "DISCLAIMER": companion.DISCLAIMER, "SYSTEM": companion.SYSTEM,
                "TOPICS": companion.TOPICS, "MED_VERB": companion._MED_VERB.pattern,
                "MED_NOUN": companion._MED_NOUN.pattern},
        "READ": {"MANUAL": extraction.MSG_MANUAL, "NO_ROWS": extraction.MSG_NO_ROWS, "CHECK": extraction.MSG_CHECK,
                 "PROMPT": extraction.VISION_PROMPT},
        "SEED": {"ASHA": seed.ASHA, "RANGES": seed.RANGES, "ASHA_REPORT_DAYS": seed.ASHA_REPORT_DAYS,
                 "FATHER": seed.FATHER, "KNEE_SHEET": seed.KNEE_SHEET, "LAB_A": seed.LAB_A, "LAB_B": seed.LAB_B},
    }


def model() -> dict:
    vec, clf = (s[1] for s in joblib.load(ROOT / "backend" / "models" / "normaliser.joblib").steps)
    scale = float(np.abs(clf.coef_).max()) / 32767
    terms = sorted(vec.vocabulary_, key=vec.vocabulary_.get)
    return {"classes": list(clf.classes_), "terms": terms, "idf": [round(float(x), 6) for x in vec.idf_],
            "intercept": [round(float(x), 6) for x in clf.intercept_], "scale": scale,
            # one row per term, one column per class
            "coef": base64.b64encode(np.round(clf.coef_.T / scale).astype("<i2").tobytes()).decode()}


files = {"data.json": json.dumps(data(), ensure_ascii=False, indent=1) + "\n",
         "normaliser.json": json.dumps(model(), ensure_ascii=False) + "\n",
         "health_model.json": (ROOT / "backend" / "models" / "health_model.json").read_text()}
if "--check" in sys.argv:
    old = [n for n, text in files.items() if not (OUT / n).exists() or (OUT / n).read_text() != text]
    if old:
        sys.exit(f"Out of date: {', '.join(old)}. Run scripts/export_edge_data.py and commit the result.")
else:
    for name, text in files.items():
        (OUT / name).write_text(text)
        print(name, len(text) // 1024, "KB")
