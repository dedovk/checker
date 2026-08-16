from __future__ import annotations

import time
from datetime import UTC
from email.utils import parsedate_to_datetime


def retry_after_seconds(value: str | None, now_timestamp: float | None = None) -> int:
    """Parses Retry-After seconds or HTTP-date and returns a safe cooldown."""
    if value and value.strip().isdigit():
        return max(1, int(value.strip()))
    if value:
        try:
            retry_at = parsedate_to_datetime(value)
            if retry_at.tzinfo is None:
                retry_at = retry_at.replace(tzinfo=UTC)
            now = time.time() if now_timestamp is None else now_timestamp
            return max(1, int(retry_at.timestamp() - now))
        except (TypeError, ValueError, OverflowError):
            pass
    return 60
