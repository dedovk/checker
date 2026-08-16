from __future__ import annotations

import argparse

import uvicorn

from buyer_checker.config import get_settings
from buyer_checker.setup_cli import configure_interactively


def main() -> None:
    parser = argparse.ArgumentParser(description="Buyer Checker local backend")
    parser.add_argument("--setup", action="store_true", help="Налаштувати API-ключі й локальний токен")
    args = parser.parse_args()

    if args.setup:
        configure_interactively()
        return

    settings = get_settings()
    if settings.host not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit("З міркувань безпеки backend можна запускати лише на localhost")

    from buyer_checker.app import app

    uvicorn.run(
        app,
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level,
        access_log=False,
        log_config=None,
    )


if __name__ == "__main__":
    main()
