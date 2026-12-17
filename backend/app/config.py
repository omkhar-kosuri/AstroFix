"""Settings, all overridable with ASTROFIX_* environment variables or a .env file."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ASTROFIX_", env_file=ROOT / ".env", extra="ignore")

    storage_dir: Path = ROOT / "storage"
    database_url: str = ""  # empty = SQLite file inside storage_dir
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    max_upload_mb: int = 150
    max_megapixels: int = 60
    max_frames_per_kind: int = 20
    workers: int = 1  # images are large: one at a time keeps memory predictable
    frontend_dist: Path = ROOT / "frontend" / "dist"
    # Requests per minute for each visitor. 0 turns a limit off.
    rate_limit_read: int = 1200
    rate_limit_write: int = 120
    rate_limit_heavy: int = 30  # uploads, samples, analysis and processing runs
    # Behind a proxy every request comes from the proxy. Name the header that holds the real address,
    # like cf-connecting-ip behind a Cloudflare tunnel. Leave empty when clients connect directly.
    trusted_proxy_header: str = ""
    api_docs: bool = True  # the interactive pages at /docs and /redoc

    @property
    def db_url(self) -> str:
        return self.database_url or f"sqlite:///{(self.storage_dir / 'astrofix.db').as_posix()}"

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def max_pixels(self) -> int:
        return self.max_megapixels * 1_000_000


@lru_cache
def get_settings() -> Settings:
    return Settings()
