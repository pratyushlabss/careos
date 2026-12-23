"""Our three models.

normalise(name)            -> (marker_code | None, confidence)   test-name classifier
anomaly(history, reading)  -> usual / unusual / learning          personal vitals baseline
trend(points, min_change)  -> direction, slope, change points     robust trend + level shifts

Trained artefacts live in backend/models (written by backend/ml/train.py). If they are
missing, each function falls back to a safe rule-based version so the API still works.
"""

from __future__ import annotations

import difflib
import json
import re
from datetime import date
from functools import lru_cache
from pathlib import Path
from statistics import median

from .catalog import MARKERS
from .config import get_settings

UNKNOWN = "__unknown__"
VITAL_FIELDS = ("heart_rate", "systolic", "diastolic", "spo2", "weight_kg")

# Defaults used when train.py has not been run. train.py tunes and saves these.
DEFAULT_ANOMALY = {
    "z_threshold": 3.5, "min_history": 7, "window": 30,
    "floors": {"heart_rate": 4.0, "systolic": 6.0, "diastolic": 4.0, "spo2": 1.0, "weight_kg": 0.6},
}
DEFAULT_TREND = {"t_threshold": 3.0, "min_segment": 2}


def _models_dir() -> Path:
    return Path(get_settings().models_dir)


# Test names ---------------------------------------------------------------------------
def clean_name(name: str) -> str:
    s = name.lower().replace("&", " and ").replace("µ", "u")
    # Dotted abbreviations: "T.S.H" -> "tsh", "R.B.C." -> "rbc"
    s = re.sub(r"\b(?:[a-z]\.){1,}[a-z]?\.?(?![a-z])", lambda m: m.group(0).replace(".", ""), s)
    s = re.sub(r"\b(method|calculated|calc|direct|test|level|levels|result)\b", " ", s)
    s = re.sub(r"[^a-z0-9+/ ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


@lru_cache
def _alias_index() -> dict[str, str]:
    idx: dict[str, str] = {}
    for code, m in MARKERS.items():
        for a in [m["name"], *m["aliases"]]:
            idx[clean_name(a)] = code
    return idx


@lru_cache
def _normaliser():
    path = _models_dir() / "normaliser.joblib"
    if not path.exists():
        return None
    import joblib

    return joblib.load(path)


def _candidates(name: str) -> list[str]:
    out = [clean_name(name)]
    inner = re.findall(r"\(([^)]*)\)", name)
    outer = re.sub(r"\([^)]*\)", " ", name)
    out += [clean_name(x) for x in inner] + [clean_name(outer)]
    for c in list(out):
        stripped = re.sub(r"^(serum|plasma|s|blood|whole blood)\s+", "", c)
        out.append(stripped)
    return [c for c in dict.fromkeys(out) if c]


def normalise(name: str) -> tuple[str | None, float]:
    """Map a test name as printed on a report to a catalog code, with a confidence 0..1."""
    if not name or not name.strip():
        return None, 0.0
    idx = _alias_index()
    for c in _candidates(name):
        if c in idx:
            return idx[c], 1.0
    model = _normaliser()
    text = clean_name(name)
    if model is not None:
        probs = model.predict_proba([text])[0]
        classes = list(model.classes_)
        best = int(probs.argmax())
        code, conf = classes[best], float(probs[best])
        if code == UNKNOWN:
            return None, round(1.0 - conf, 3)
        return code, round(conf, 3)
    match = difflib.get_close_matches(text, list(idx), n=1, cutoff=0.0)
    if not match:
        return None, 0.0
    score = difflib.SequenceMatcher(None, text, match[0]).ratio()
    return (idx[match[0]], round(score, 3)) if score >= 0.5 else (None, round(score, 3))


# Vitals -------------------------------------------------------------------------------
@lru_cache
def anomaly_params() -> dict:
    path = _models_dir() / "anomaly.json"
    return {**DEFAULT_ANOMALY, **json.loads(path.read_text())} if path.exists() else DEFAULT_ANOMALY


def anomaly(history: list[dict], reading: dict) -> dict:
    """Compare one reading with the person's own recent readings (median and MAD).

    history: earlier readings (dicts with VITAL_FIELDS), any order, most recent `window` used.
    Returns {"assessment": "usual"|"unusual"|"learning", "unusual": {field: detail}}.
    """
    p = anomaly_params()
    recent = history[-p["window"]:]
    checked, flagged = 0, {}
    for f in VITAL_FIELDS:
        v = reading.get(f)
        if v is None:
            continue
        past = [h[f] for h in recent if h.get(f) is not None]
        if len(past) < p["min_history"]:
            continue
        checked += 1
        med = median(past)
        mad = median([abs(x - med) for x in past]) * 1.4826
        scale = max(mad, p["floors"].get(f, 1.0))
        z = (float(v) - med) / scale
        if abs(z) >= p["z_threshold"]:
            band = p["z_threshold"] * scale
            flagged[f] = {"value": float(v), "usual_low": round(med - band, 1),
                          "usual_high": round(med + band, 1), "score": round(z, 2)}
    if checked == 0:
        return {"assessment": "learning", "unusual": {}}
    return {"assessment": "unusual" if flagged else "usual", "unusual": flagged}


# Trends -------------------------------------------------------------------------------
@lru_cache
def trend_params() -> dict:
    path = _models_dir() / "trend.json"
    return {**DEFAULT_TREND, **json.loads(path.read_text())} if path.exists() else DEFAULT_TREND


def _to_date(d) -> date:
    return d if isinstance(d, date) else date.fromisoformat(str(d)[:10])


def _best_split(vals: list[float], min_seg: int) -> tuple[int, float, float]:
    best = (-1, 0.0, 0.0)
    for k in range(min_seg, len(vals) - min_seg + 1):
        a, b = vals[:k], vals[k:]
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        resid = [x - ma for x in a] + [x - mb for x in b]
        sd = (sum(r * r for r in resid) / max(len(vals) - 2, 1)) ** 0.5
        t = abs(mb - ma) / (max(sd, 1e-9) * (1 / len(a) + 1 / len(b)) ** 0.5)
        if t > best[1]:
            best = (k, t, mb - ma)
    return best


def trend(points: list[dict], min_change: float) -> dict:
    """points: [{"date": ISO date, "value": number}], any order.

    Direction uses the Theil-Sen slope over the whole span (robust to one odd value);
    a change of at least min_change across the span counts as rising or falling.
    Change points are level shifts found by binary segmentation.
    """
    pts = sorted(((_to_date(p["date"]), float(p["value"])) for p in points), key=lambda x: x[0])
    if len(pts) < 2:
        return {"direction": "insufficient", "slope_per_year": None, "change": None,
                "last_change": None, "change_points": []}
    t0 = pts[0][0]
    xs = [(d - t0).days for d, _ in pts]
    ys = [v for _, v in pts]
    slopes = [(ys[j] - ys[i]) / (xs[j] - xs[i]) for i in range(len(pts)) for j in range(i + 1, len(pts))
              if xs[j] != xs[i]]
    slope = median(slopes) if slopes else 0.0
    span = xs[-1] - xs[0]
    total = slope * span
    direction = "rising" if total >= min_change else "falling" if total <= -min_change else "stable"
    p = trend_params()
    cps: list[str] = []

    def segment(lo: int, hi: int) -> None:
        vals = ys[lo:hi]
        if len(vals) < 2 * p["min_segment"]:
            return
        k, t, diff = _best_split(vals, p["min_segment"])
        if k > 0 and t >= p["t_threshold"] and abs(diff) >= min_change:
            cps.append(pts[lo + k][0].isoformat())
            segment(lo, lo + k)
            segment(lo + k, hi)

    segment(0, len(ys))
    return {"direction": direction, "slope_per_year": round(slope * 365.25, 4), "change": round(total, 4),
            "last_change": round(ys[-1] - ys[-2], 4), "change_points": sorted(cps)}
