from __future__ import annotations

import getpass

from buyer_checker.config import user_config_path
from buyer_checker.secrets_store import ensure_local_token, set_secret


def validate_api_key(value: str, service_name: str) -> str:
    key = value.strip()
    if not key:
        raise ValueError(f"{service_name} API key is empty")
    if len(key) < 8:
        raise ValueError(f"{service_name} API key is unexpectedly short")
    if not key.isprintable() or any(character.isspace() for character in key):
        raise ValueError(f"{service_name} API key contains whitespace or control characters")
    return key


def store_blackpost_key(value: str) -> None:
    set_secret("blackpost_api_key", validate_api_key(value, "BlackPost"))


def configure_interactively() -> None:
    print("Buyer Checker setup")
    print("Secrets will be stored in Windows Credential Manager.\n")

    blackpost_key = getpass.getpass("BlackPost API key (Enter to skip): ").strip()
    if blackpost_key:
        try:
            store_blackpost_key(blackpost_key)
        except ValueError as error:
            raise SystemExit(f"Invalid key: {error}. Use right-click or Shift+Insert to paste.") from error

    blackbox_key = getpass.getpass("BlackBox API key (Enter to skip): ").strip()
    if blackbox_key:
        try:
            set_secret("blackbox_api_key", validate_api_key(blackbox_key, "BlackBox"))
        except ValueError as error:
            raise SystemExit(f"Invalid key: {error}. Use right-click or Shift+Insert to paste.") from error

    token = ensure_local_token()
    print("\nLocal token for Chrome Extension settings:")
    print(token)
    print("\nDo not publish this token. Run setup again to view it later.")
    print(f"Non-secret configuration: {user_config_path()}")
