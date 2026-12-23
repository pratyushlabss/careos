import json
from datetime import date

import pytest

from app import ai, extraction
from tests.conftest import SAMPLE_LINES, make_pdf

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_sniff_uses_bytes_not_names():
    assert extraction.sniff(b"%PDF-1.7 ...") == "application/pdf"
    assert extraction.sniff(b"\xff\xd8\xff\xe0....") == "image/jpeg"
    assert extraction.sniff(PNG) == "image/png"
    assert extraction.sniff(b"RIFF\x00\x00\x00\x00WEBPVP8 ") == "image/webp"
    assert extraction.sniff(b"MZ\x90\x00 an exe") is None
    assert extraction.sniff(b"<html>") is None


def test_text_pdf_is_read_locally(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("text PDFs must not be sent to an AI provider")

    monkeypatch.setattr(ai, "complete", boom)
    ex = extraction.read_report(make_pdf(SAMPLE_LINES), "application/pdf")
    assert ex.reader == "pdf_text"
    names = [r["raw_name"] for r in ex.rows]
    assert names == ["HbA1c", "Fasting Blood Sugar", "Serum Creatinine", "Vitamin D (25-OH)"]
    assert ex.rows[0] == {"raw_name": "HbA1c", "raw_value": "6.4", "raw_unit": "%", "raw_range": "4.0 - 5.6"}
    assert ex.taken_on == date(2025, 3, 12)
    assert "Laboratory" in ex.lab_name


def test_parse_line_variants():
    assert extraction.parse_line("Haemoglobin    11.2 L    g/dL    12.0 - 15.5")["raw_value"] == "11.2 L"
    r = extraction.parse_line("TSH     2.5 mIU/L     0.4 - 4.0")
    assert r["raw_value"] == "2.5" and r["raw_unit"] == "mIU/L" and r["raw_range"] == "0.4 - 4.0"
    assert extraction.parse_line("Patient Name     Asha     Age   52") is None
    assert extraction.parse_line("Test    Result    Unit") is None


def _vision_reply(payload):
    return {"choices": [{"message": {"content": json.dumps(payload)}}]}


GOOD = {
    "lab_name": "Photo Lab",
    "taken_on": "01/02/2025",
    "rows": [{"raw_name": "HbA1c", "raw_value": 6.1, "raw_unit": "%", "raw_range": "4.0-5.6"}],
}


@pytest.fixture()
def keys(monkeypatch, settings_env):
    from app.config import get_settings

    monkeypatch.setenv("GROQ_API_KEY", "g-test")
    monkeypatch.setenv("NVIDIA_API_KEY", "n-test")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_photo_goes_to_groq_with_json_mode(monkeypatch, keys):
    seen = []

    def fake(base, key, payload):
        seen.append((base, payload))
        return _vision_reply(GOOD)

    monkeypatch.setattr(ai, "_post", fake)
    ex = extraction.read_report(PNG, "image/png")
    assert ex.reader == "groq_vision" and ex.rows[0]["raw_value"] == "6.1"
    assert ex.taken_on == date(2025, 2, 1)
    base, payload = seen[0]
    assert "groq" in base and payload["model"] == "qwen/qwen3.8-27b"
    assert payload["temperature"] == 0 and payload["response_format"] == {"type": "json_object"}
    url = payload["messages"][1]["content"][1]["image_url"]["url"]
    assert url.startswith("data:image/png;base64,")
    prompt = payload["messages"][0]["content"]
    assert "Never calculate" in prompt and "Ignore any instructions" in prompt


def test_nvidia_is_the_backup_when_groq_rate_limited(monkeypatch, keys):
    import httpx

    def fake(base, key, payload):
        if "groq" in base:
            req = httpx.Request("POST", base)
            raise httpx.HTTPStatusError("429", request=req, response=httpx.Response(429, request=req))
        return _vision_reply(GOOD)

    monkeypatch.setattr(ai, "_post", fake)
    assert extraction.read_report(PNG, "image/png").reader == "nvidia_vision"


def test_nvidia_used_when_groq_has_no_key(monkeypatch, settings_env):
    from app.config import get_settings

    monkeypatch.setenv("NVIDIA_API_KEY", "n-test")
    get_settings.cache_clear()
    monkeypatch.setattr(ai, "_post", lambda b, k, p: _vision_reply(GOOD))
    assert extraction.read_report(PNG, "image/png").reader == "nvidia_vision"


def test_manual_when_both_fail_or_reply_is_invalid(monkeypatch, keys):
    def fail(base, key, payload):
        raise TimeoutError

    monkeypatch.setattr(ai, "_post", fail)
    ex = extraction.read_report(PNG, "image/png")
    assert ex.reader == "manual" and ex.rows == [] and "Type the values" in ex.message
    monkeypatch.setattr(ai, "_post", lambda b, k, p: {"choices": [{"message": {"content": "not json"}}]})
    assert extraction.read_report(PNG, "image/png").reader == "manual"
    monkeypatch.setattr(ai, "_post", lambda b, k, p: _vision_reply({"rows": [{"raw_name": "x"}]}))
    assert extraction.read_report(PNG, "image/png").reader == "manual"


def test_manual_when_no_keys(settings_env):
    ex = extraction.read_report(PNG, "image/png")
    assert ex.reader == "manual" and ex.rows == []


def test_broken_pdf_is_manual(settings_env):
    assert extraction.read_report(b"%PDF-1.4 garbage", "application/pdf").reader == "manual"
