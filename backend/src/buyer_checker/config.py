from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CHECKER_",
        case_sensitive=False,
        extra="ignore",
    )

    host: str = "127.0.0.1"
    port: int = 8765
    log_level: str = "info"

    local_token: str | None = None
    extension_id: str | None = None
    requests_per_minute: int = Field(default=30, ge=1, le=600)

    request_timeout_seconds: float = Field(default=6.0, gt=0, le=30)
    cache_ttl_seconds: int = Field(default=300, ge=0, le=3600)

    blackpost_api_key: str | None = None
    blackpost_base_url: str = "https://blackpost.com.ua/api/v1"

    blackbox_api_key: str | None = None
    blackbox_api_url: str = "https://blackbox.net.ua/api"


def user_config_path() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    base = Path(local_app_data) if local_app_data else Path.home() / ".buyer-checker"
    return base / "BuyerChecker" / "config.env"


@lru_cache
def get_settings() -> Settings:
    return Settings(_env_file=(Path.cwd() / ".env", user_config_path()))
