"""Private report files: a local folder in development, a private Supabase Storage bucket in production."""

from __future__ import annotations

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

    def delete(self, key: str) -> None:
        p = self._path(key)
        if p.exists():
            p.unlink()


class SupabaseStorage:
    def __init__(self, url: str, service_key: str, bucket: str):
        self.base = f"{url.rstrip('/')}/storage/v1/object/{bucket}"
        self.headers = {"Authorization": f"Bearer {service_key}", "apikey": service_key}

    def put(self, key: str, data: bytes, mime: str) -> None:
        r = httpx.post(f"{self.base}/{key}", content=data, timeout=30,
                       headers={**self.headers, "Content-Type": mime, "x-upsert": "true"})
        r.raise_for_status()

    def get(self, key: str) -> bytes | None:
        r = httpx.get(f"{self.base}/{key}", headers=self.headers, timeout=30)
        return r.content if r.status_code == 200 else None

    def delete(self, key: str) -> None:
        # Supabase removes objects with DELETE /object/{bucket} and a list of paths.
        httpx.request("DELETE", self.base, json={"prefixes": [key]}, headers=self.headers, timeout=30)


def get_storage() -> LocalStorage | SupabaseStorage:
    s = get_settings()
    if s.storage_mode == "supabase":
        return SupabaseStorage(s.supabase_url, s.supabase_service_key, s.supabase_bucket)
    return LocalStorage(s.storage_dir)
