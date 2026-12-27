"""All settings, read from the environment or backend/.env. No secret has a real default."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-only-change-me-dev-only-change-me"
BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    # Database: SQLite locally, Supabase PostgreSQL (session pooler) in production.
    database_url: str = f"sqlite:///{BACKEND_DIR / 'mycareos.db'}"

    # Sign-in: "demo" (no accounts), "supabase" (real accounts) or "both".
    auth_mode: Literal["demo", "supabase", "both"] = "demo"
    jwt_secret: str = DEV_SECRET
    demo_token_hours: int = 24
    supabase_url: str = ""
    supabase_service_key: str = ""  # server only: used for Storage

    # Report files: "local" folder or Supabase "supabase" Storage bucket.
    storage_mode: str = "local"
    storage_dir: str = str(BACKEND_DIR / "storage")
    supabase_bucket: str = "reports"

    # AI: Groq first, NVIDIA as backup. Both OpenAI-compatible.
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_vision_model: str = "qwen/qwen3.8-27b"
    groq_chat_model: str = "openai/gpt-oss-20b"
    nvidia_api_key: str = ""
    nvidia_base_url: str = "https://integrate.api.nvidia.com/v1"
    nvidia_vision_model: str = "meta/llama-3.2-90b-vision-instruct"
    nvidia_chat_model: str = "openai/gpt-oss-20b"
    ai_timeout_seconds: float = 45.0

    # Web
    cors_origins: str = "http://localhost:3000"
    max_upload_mb: int = 8
    upload_per_hour: int = 10
    ask_per_hour: int = 30

    # Models trained by backend/ml/train.py
    models_dir: str = str(BACKEND_DIR / "models")

    @model_validator(mode="after")
    def _private_secret(self):
        # Anyone who knows the secret can sign a demo token for any user, including a real account.
        if self.auth_mode == "both" and (self.jwt_secret == DEV_SECRET or len(self.jwt_secret) < 32):
            raise ValueError("AUTH_MODE=both needs JWT_SECRET set to a random string of 32 characters or more")
        return self

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def cors_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
