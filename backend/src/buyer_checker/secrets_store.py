from __future__ import annotations

import secrets
from dataclasses import dataclass

import keyring

SERVICE_NAME = "BuyerChecker"


@dataclass(frozen=True)
class StoredSecrets:
    local_token: str | None
    blackbox_api_key: str | None
    blackpost_api_key: str | None


def get_secret(name: str) -> str | None:
    value = keyring.get_password(SERVICE_NAME, name)
    return value.strip() if value and value.strip() else None


def set_secret(name: str, value: str) -> None:
    keyring.set_password(SERVICE_NAME, name, value.strip())


def load_stored_secrets() -> StoredSecrets:
    return StoredSecrets(
        local_token=get_secret("local_token"),
        blackbox_api_key=get_secret("blackbox_api_key"),
        blackpost_api_key=get_secret("blackpost_api_key"),
    )


def ensure_local_token() -> str:
    existing = get_secret("local_token")
    if existing:
        return existing
    token = secrets.token_urlsafe(32)
    set_secret("local_token", token)
    return token
