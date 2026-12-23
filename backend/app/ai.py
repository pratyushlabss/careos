"""AI providers. Groq first; NVIDIA if Groq has no key, is rate limited or fails. Both OpenAI-compatible.

Callers apply the same safety checks whichever provider answered. Tests replace _post.
"""

from __future__ import annotations

import logging

import httpx

from .config import get_settings

log = logging.getLogger("mycareos.ai")


class AIUnavailable(Exception):
    pass


def providers(kind: str) -> list[tuple[str, str, str, str]]:
    """(name, base_url, api_key, model) in fallback order, only those with a key."""
    s = get_settings()
    out = [
        ("groq", s.groq_base_url, s.groq_api_key, s.groq_vision_model if kind == "vision" else s.groq_chat_model),
        ("nvidia", s.nvidia_base_url, s.nvidia_api_key,
         s.nvidia_vision_model if kind == "vision" else s.nvidia_chat_model),
    ]
    return [p for p in out if p[2]]


def _post(base_url: str, api_key: str, payload: dict) -> dict:
    r = httpx.post(f"{base_url.rstrip('/')}/chat/completions", json=payload,
                   headers={"Authorization": f"Bearer {api_key}"}, timeout=get_settings().ai_timeout_seconds)
    r.raise_for_status()
    return r.json()


def complete(messages: list[dict], kind: str, json_mode: bool = False, max_tokens: int = 1500,
             temperature: float = 0.0) -> tuple[str, str]:
    """Returns (text, provider name). Raises AIUnavailable when no provider answers."""
    for name, base, key, model in providers(kind):
        payload = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        try:
            data = _post(base, key, payload)
            text = data["choices"][0]["message"]["content"]
            if not text or not text.strip():
                raise ValueError("empty reply")
            return text, name
        except Exception as exc:  # rate limit (429), server error, timeout, bad JSON: try the next one
            log.warning("AI provider %s failed: %s", name, type(exc).__name__)
            continue
    raise AIUnavailable("no AI provider answered")
