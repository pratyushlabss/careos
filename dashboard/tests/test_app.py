"""Smoke test with Streamlit's AppTest. Needs DASHBOARD_DATABASE_URL pointing at a database with gold tables."""

import os
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(not os.environ.get("DASHBOARD_DATABASE_URL"), reason="no database with gold tables")


def test_dashboard_renders_without_names():
    from streamlit.testing.v1 import AppTest

    at = AppTest.from_file(str(Path(__file__).resolve().parents[1] / "app.py"), default_timeout=60).run()
    assert not at.exception, at.exception
    assert not at.error
    assert at.title[0].value == "MyCareOS pipeline"
    page = " ".join(str(m.value) for m in at.metric) + " ".join(str(c.value) for c in at.caption)
    assert "Raman" not in page
    for df in at.dataframe:
        assert not any("name" == c for c in df.value.columns)
        assert "Raman" not in df.value.to_string()
