"""Private report files: a local folder in development, a private Supabase Storage bucket in production."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import httpx

from .config import get_settings


class LocalStorage:
    def __init__(self, root: str):
        self.root = Path(root).resolve()

    def _path(self, key: str) -> Path:
        p = (self.root / key).resolve()
        if self.root not in p.parents:
            raise ValueError("bad storage key")
        return p

    def put(self, key: str, data: bytes, mime: str) -> None:
        p = self._path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def get(self, key: str) -> bytes | None:
        p = self._path(key)
        return p.read_bytes() if p.exists() else None

    def delete(self, *keys: str) -> None:
        for key in keys:
            self._path(key).unlink(missing_ok=True)


class SupabaseStorage:
    """Failures are raised, never hidden: a person who deletes their data must not be told it worked while
    the file is still there."""

    BATCH = 1000  # the most paths Supabase accepts in one delete

    def __init__(self, url: str, service_key: str, bucket: str, transport: httpx.BaseTransport | None = None):
        self.path = f"/storage/v1/object/{bucket}"
        # One client keeps the connection open, so each file skips a new TLS handshake.
        self.http = httpx.Client(base_url=url.rstrip("/"), timeout=30, transport=transport,
                                 headers={"Authorization": f"Bearer {service_key}", "apikey": service_key})

    def put(self, key: str, data: bytes, mime: str) -> None:
        self.http.post(f"{self.path}/{key}", content=data,
                       headers={"Content-Type": mime, "x-upsert": "true"}).raise_for_status()

    def get(self, key: str) -> bytes | None:
        r = self.http.get(f"{self.path}/{key}")
        if r.status_code == 404 or (r.status_code == 400 and "not_found" in r.text):
            return None  # Supabase answers 400 with a not_found body when the file does not exist
        r.raise_for_status()
        return r.content

    def delete(self, *keys: str) -> None:
        for i in range(0, len(keys), self.BATCH):
            self.http.request("DELETE", self.path, json={"prefixes": list(keys[i:i + self.BATCH])}).raise_for_status()


@lru_cache
def _supabase(url: str, service_key: str, bucket: str) -> SupabaseStorage:
    return SupabaseStorage(url, service_key, bucket)


def get_storage() -> LocalStorage | SupabaseStorage:
    s = get_settings()
    if s.storage_mode == "supabase":
        return _supabase(s.supabase_url, s.supabase_service_key, s.supabase_bucket)
    return LocalStorage(s.storage_dir)
