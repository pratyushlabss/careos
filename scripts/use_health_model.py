"""Copies a model trained by ml/mycareos_ml.ipynb into the app. Run it after a new training, then export_edge_data.py.

    backend/.venv/bin/python scripts/use_health_model.py [folder with the notebook's results]

The app only says "ask a doctor" when a score is also above the typical one, so how many people each score finds and
clears is counted again here, on the same people the notebook kept for its final test.
"""

import csv
import json
import math
import sys
from pathlib import Path

from sklearn.model_selection import train_test_split

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
from app.scores import run  # noqa: E402

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "ml" / "ml_output"
KEEP = ("title", "inputs", "typical", "median", "auc", "model")

package = json.loads((SRC / "health_model.json").read_text())
with (SRC / "final_models.csv").open() as f:
    tested = {r["condition"]: r for r in csv.DictReader(f)}
with (SRC / "ready_data.csv").open() as f:
    people = [{k: float(v) if v else None for k, v in r.items()} for r in csv.DictReader(f)]


def counts(rows: list, cut: float) -> tuple[int, int]:
    ill, well = ([p for p, y in rows if y == want] for want in (1, 0))
    return round(100 * sum(p >= cut for p in ill) / len(ill)), round(100 * sum(p < cut for p in well) / len(well))


out = {}
for code, c in package["conditions"].items():
    t = tested[c["title"]]
    asked = [p for p in people if p[f"label_{code}"] is not None]
    y = [int(p[f"label_{code}"]) for p in asked]
    _, test = train_test_split(list(range(len(y))), test_size=0.2, stratify=y, random_state=42)  # as in the notebook
    rows = [(run(c["model"], [asked[i][k] for k in c["inputs"]]), y[i]) for i in test]
    before = (int(t["finds (of 100 who have it)"]), int(t["clears (of 100 who do not)"]))
    assert counts(rows, c["cut"]) == before, f"{code}: these are not the people the notebook tested on"
    cut = max(c["cut"], math.floor(100 * c["typical"] + 0.5) / 100 + 0.005)  # shown as at least one more than typical
    finds, clears = counts(rows, cut)
    print(f"{code}: finds {before[0]} -> {finds}, clears {before[1]} -> {clears} of 100")
    out[code] = {k: c[k] for k in KEEP} | {
        "cut": cut, "finds": finds, "clears": clears,
        # the test results add little to what age and sex alone give, and the app says so
        "mostly_age_sex": float(t["test ROC AUC"]) - float(t["age and sex only"]) < 0.05}
path = ROOT / "backend" / "models" / "health_model.json"
path.write_text(json.dumps({"made_on": package["made_on"], "conditions": out}, separators=(",", ":")) + "\n")
print(path.relative_to(ROOT), path.stat().st_size // 1024, "KB:", ", ".join(out))
