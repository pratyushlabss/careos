"""Train and save MyCareOS models. Run from backend/:  python -m ml.train

Writes backend/models/normaliser.joblib, anomaly.json, trend.json and metrics.json.
All training data is synthetic (generated here from catalog.py); no patient data is used.
"""

from __future__ import annotations

import json
import random
import sys
from datetime import date, timedelta
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

import joblib  # noqa: E402
from sklearn.feature_extraction.text import TfidfVectorizer  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.pipeline import make_pipeline  # noqa: E402

from app import ml  # noqa: E402
from app.catalog import MARKERS  # noqa: E402

OUT = BACKEND / "models"

JUNK = [
    "patient name", "age", "sex", "gender", "referred by", "ref by dr", "sample type", "sample collected",
    "report date", "collection date", "registration no", "lab no", "page 1 of 2", "method", "specimen",
    "remarks", "interpretation", "end of report", "authorised signatory", "pathologist", "doctor",
    "phone", "address", "email", "barcode", "uhid", "visit no", "billing date", "reported on",
    "test name", "result", "unit", "reference range", "biological reference interval", "note",
    "comments", "clinical history", "verified by", "printed on", "status final", "department of biochemistry",
    "haematology", "biochemistry", "lipid profile", "complete blood count", "liver function test",
    "kidney function test", "thyroid profile", "urine routine", "colour", "appearance", "specific gravity",
]

# Real-looking names that never appear verbatim in the catalog: the honest test set.
HANDWRITTEN = {
    "Glycosylated Hb": "hba1c", "HbA1C (Glycated Hemoglobin)": "hba1c", "Hb A1c %": "hba1c",
    "Fasting Plasma Sugar": "glucose_fasting", "Glucose - Fasting": "glucose_fasting",
    "Blood Sugar (Fasting)": "glucose_fasting", "PP Glucose": "glucose_pp",
    "Glucose Post Prandial (2 hrs)": "glucose_pp", "S.Creatinine": "creatinine",
    "Creatinine, Serum": "creatinine", "Vitamin-D (25-OH)": "vitamin_d", "25 OH Vit D3": "vitamin_d",
    "T.S.H": "tsh", "TSH - Ultrasensitive": "tsh", "Thyroid Stimulating Hormone (TSH)": "tsh",
    "HDL Chol.": "hdl", "H.D.L Cholesterol": "hdl", "LDL Chol (Direct)": "ldl", "L.D.L": "ldl",
    "Cholesterol - Total": "total_cholesterol", "Serum Triglyceride": "triglycerides",
    "Haemoglobin (Hb)": "haemoglobin", "Hemoglobin Hb": "haemoglobin", "Total Leucocyte Count (TLC)": "wbc",
    "W.B.C Count": "wbc", "Platelet Count (PLT)": "platelets", "R.B.C. Count": "rbc",
    "PCV (Haematocrit)": "hematocrit", "SGPT (ALT)": "alt", "S.G.O.T": "ast", "Alk. Phosphatase": "alp",
    "Bilirubin - Total": "bilirubin_total", "Serum Albumin": "albumin", "Uric Acid, Serum": "uric_acid",
    "Sodium (Na+)": "sodium", "Potassium (K+)": "potassium", "Calcium, Total": "calcium",
    "Free Thyroxine (FT4)": "free_t4", "Vit. B12": "vitamin_b12", "C - Reactive Protein": "crp",
    "Urine Microalbumin/Creatinine": "urine_acr", "eGFR (CKD-EPI)": "egfr", "B.U.N": "bun",
    "Serum Ferritin": "ferritin", "Mean Corpuscular Volume (MCV)": "mcv",
}


def typo(s: str, rng: random.Random) -> str:
    if len(s) < 4:
        return s
    i = rng.randrange(1, len(s) - 1)
    kind = rng.choice(["drop", "swap", "dup", "space"])
    if kind == "drop":
        return s[:i] + s[i + 1:]
    if kind == "swap":
        return s[:i - 1] + s[i] + s[i - 1] + s[i + 1:]
    if kind == "dup":
        return s[:i] + s[i] + s[i:]
    return s[:i] + " " + s[i:]


def variants(alias: str, rng: random.Random, n: int) -> list[str]:
    base = [alias, f"serum {alias}", f"s. {alias}", f"{alias} level", f"{alias}, total", alias.upper(),
            f"{alias} (calculated)", alias.replace(" ", ""), alias.replace(" ", "-")]
    out = list(base)
    for _ in range(n):
        out.append(typo(rng.choice(base), rng))
    return out


def build_names(seed: int, n_typos: int) -> tuple[list[str], list[str]]:
    rng = random.Random(seed)
    xs, ys = [], []
    for code, m in MARKERS.items():
        for a in [m["name"], *m["aliases"]]:
            for v in variants(a, rng, n_typos):
                xs.append(ml.clean_name(v))
                ys.append(code)
    for j in JUNK:
        for v in [j, typo(j, rng), j.upper(), typo(j, rng)]:
            xs.append(ml.clean_name(v))
            ys.append(ml.UNKNOWN)
    return xs, ys


def train_normaliser() -> dict:
    x_train, y_train = build_names(seed=1, n_typos=6)
    model = make_pipeline(
        TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True),
        LogisticRegression(alpha=0.05, max_iter=3000),
    )
    model.fit(x_train, y_train)
    OUT.mkdir(exist_ok=True)
    joblib.dump(model, OUT / "normaliser.joblib")
    ml._normaliser.cache_clear()

    x_test, y_test = build_names(seed=99, n_typos=3)
    pred = model.predict(x_test)
    typo_acc = sum(p == y for p, y in zip(pred, y_test, strict=True)) / len(y_test)
    hand_ok = sum(ml.normalise(n)[0] == c for n, c in HANDWRITTEN.items())
    misses = {n: ml.normalise(n)[0] for n, c in HANDWRITTEN.items() if ml.normalise(n)[0] != c}
    junk_rejected = sum(ml.normalise(j)[0] is None for j in ["patient id", "sample received on",
                                                             "dr signature", "final report", "page 2"])
    return {"train_rows": len(x_train), "typo_test_rows": len(x_test), "typo_test_accuracy": round(typo_acc, 4),
            "handwritten_accuracy": round(hand_ok / len(HANDWRITTEN), 4), "handwritten_n": len(HANDWRITTEN),
            "handwritten_misses": misses, "junk_rejected_of_5": junk_rejected}


def _f1(tp: int, fp: int, fn: int) -> tuple[float, float, float]:
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return p, r, (2 * p * r / (p + r) if p + r else 0.0)


def simulate_vitals(rng: random.Random, people: int):
    cases = []
    sds = {"heart_rate": 4, "systolic": 6, "diastolic": 4, "spo2": 0.8, "weight_kg": 0.4}
    for _ in range(people):
        base = {"heart_rate": rng.uniform(58, 85), "systolic": rng.uniform(105, 140),
                "diastolic": rng.uniform(65, 90), "spo2": rng.uniform(95, 99), "weight_kg": rng.uniform(45, 100)}
        hist = [{f: rng.gauss(base[f], sds[f]) for f in base} for _ in range(20)]
        for _ in range(10):
            r = {f: rng.gauss(base[f], sds[f]) for f in base}
            label = rng.random() < 0.15
            if label:
                f = rng.choice(list(base))
                r[f] = base[f] + rng.choice([-1, 1]) * rng.uniform(5, 8) * sds[f]
            cases.append((hist, r, label))
    return cases


def tune_anomaly() -> dict:
    train, test = simulate_vitals(random.Random(5), 150), simulate_vitals(random.Random(6), 150)

    def score(z: float, cases) -> tuple[float, float, float]:
        ml.anomaly_params.cache_clear()
        params = {**ml.DEFAULT_ANOMALY, "z_threshold": z}
        (OUT / "anomaly.json").write_text(json.dumps(params))
        tp = fp = fn = 0
        for hist, r, label in cases:
            pred = ml.anomaly(hist, r)["assessment"] == "unusual"
            tp += pred and label
            fp += pred and not label
            fn += (not pred) and label
        return _f1(tp, fp, fn)

    grid = [2.5, 3.0, 3.5, 4.0, 4.5, 5.0]
    best = max(grid, key=lambda z: score(z, train)[2])
    p, r, f = score(best, test)
    return {"z_threshold": best, "test_precision": round(p, 4), "test_recall": round(r, 4), "test_f1": round(f, 4)}


def simulate_series(rng: random.Random, n: int):
    cases = []
    for _ in range(n):
        code = rng.choice(list(MARKERS))
        mc = MARKERS[code]["min_change"]
        length = rng.randint(4, 10)
        level = rng.uniform(1, 5) * mc * 3
        shift_at = rng.randint(2, length - 2) if rng.random() < 0.5 else None
        size = rng.choice([-1, 1]) * rng.uniform(1.5, 3) * mc
        start = date(2023, 1, 1)
        pts = []
        for i in range(length):
            v = level + (size if shift_at is not None and i >= shift_at else 0) + rng.gauss(0, 0.2 * mc)
            pts.append({"date": (start + timedelta(days=120 * i)).isoformat(), "value": v})
        cases.append((pts, mc, shift_at))
    return cases


def tune_trend() -> dict:
    train, test = simulate_series(random.Random(7), 400), simulate_series(random.Random(8), 400)

    def score(t: float, cases) -> tuple[float, float, float]:
        ml.trend_params.cache_clear()
        (OUT / "trend.json").write_text(json.dumps({**ml.DEFAULT_TREND, "t_threshold": t}))
        tp = fp = fn = 0
        for pts, mc, shift_at in cases:
            cps = ml.trend(pts, mc)["change_points"]
            if shift_at is None:
                fp += len(cps)
                continue
            truth = pts[shift_at]["date"]
            hit = any(abs(date.fromisoformat(c).toordinal() - date.fromisoformat(truth).toordinal()) <= 120
                      for c in cps)
            tp += hit
            fn += not hit
            fp += len(cps) - (1 if hit else 0)
        return _f1(tp, fp, fn)

    grid = [2.0, 2.5, 3.0, 3.5, 4.0, 5.0, 6.0]
    best = max(grid, key=lambda t: score(t, train)[2])
    p, r, f = score(best, test)
    return {"t_threshold": best, "test_precision": round(p, 4), "test_recall": round(r, 4), "test_f1": round(f, 4)}


def main() -> None:
    OUT.mkdir(exist_ok=True)
    metrics = {"normaliser": train_normaliser(), "anomaly": tune_anomaly(), "trend": tune_trend(),
               "data": "synthetic, generated from catalog.py"}
    (OUT / "metrics.json").write_text(json.dumps(metrics, indent=2))
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
