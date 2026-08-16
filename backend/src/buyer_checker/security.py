from __future__ import annotations

import secrets
import time
from collections import deque

from fastapi import Header, HTTPException, Request, status


class LocalSecurity:
    def __init__(
        self,
        local_token: str,
        extension_id: str | None,
        requests_per_minute: int,
    ) -> None:
        self.local_token = local_token
        self.extension_id = extension_id
        self.requests_per_minute = requests_per_minute
        self._request_times: deque[float] = deque()

    async def authorize(
        self,
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> None:
        expected = f"Bearer {self.local_token}"
        if not authorization or not secrets.compare_digest(authorization, expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Невірний локальний токен",
            )

        origin = request.headers.get("origin")
        if origin and not self._origin_allowed(origin):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Це джерело не має доступу до локального API",
            )

        now = time.monotonic()
        cutoff = now - 60
        while self._request_times and self._request_times[0] <= cutoff:
            self._request_times.popleft()
        if len(self._request_times) >= self.requests_per_minute:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Забагато локальних запитів",
            )
        self._request_times.append(now)

    def _origin_allowed(self, origin: str) -> bool:
        if not origin.startswith("chrome-extension://"):
            return False
        if not self.extension_id:
            return True
        return origin == f"chrome-extension://{self.extension_id}"
