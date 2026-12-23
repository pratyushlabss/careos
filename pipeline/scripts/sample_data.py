"""Load sample data into a database through the real API, for checking the pipeline locally and in CI.

Usage (from the repo root):  DATABASE_URL=postgresql://... backend/.venv/bin/python pipeline/scripts/sample_data.py
Creates two demo users (synthetic data only) and uploads and confirms one text PDF with an edit.
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("AUTH_MODE", "demo")

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from tests.conftest import SAMPLE_LINES, make_pdf  # noqa: E402

with TestClient(app) as c:
    for i in range(2):
        h = {"Authorization": f"Bearer {c.post('/auth/demo').json()['token']}"}
        pid = c.get("/profiles", headers=h).json()[0]["id"]
        rep = c.post(f"/profiles/{pid}/reports", headers=h,
                     files={"file": ("r.pdf", make_pdf(SAMPLE_LINES + [f"Run|{i}"]), "application/pdf")}).json()
        rows = [{k: r[k] for k in ("raw_name", "raw_value", "raw_unit", "raw_range")} for r in rep["rows"]]
        rows[-1]["raw_value"] = "22"  # one user correction
        r = c.post(f"/profiles/{pid}/reports/{rep['id']}/confirm", headers=h,
                   json={"taken_on": "2025-03-12", "rows": rows})
        assert r.status_code == 200, r.text
print("sample data loaded")
