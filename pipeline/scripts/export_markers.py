"""Write seeds/markers.csv from backend/app/catalog.py so dbt and the API share one catalog."""

import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.catalog import MARKERS  # noqa: E402

out = Path(__file__).resolve().parents[1] / "seeds" / "markers.csv"
with out.open("w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["marker_code", "marker_name", "loinc", "area", "standard_unit", "min_change"])
    for code, m in MARKERS.items():
        w.writerow([code, m["name"], m["loinc"], m["area"], m["unit"], m["min_change"]])
print(f"wrote {out} ({len(MARKERS)} markers)")
