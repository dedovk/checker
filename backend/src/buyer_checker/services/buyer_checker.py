from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

from buyer_checker.adapters.base import BuyerServiceAdapter
from buyer_checker.schemas import CheckResponse, EnabledServices, ServiceResult, ServiceStatus
from buyer_checker.services.phone_normalizer import mask_phone

SUCCESS_STATUSES = {ServiceStatus.FOUND, ServiceStatus.NOT_FOUND}
CACHEABLE_STATUSES = SUCCESS_STATUSES | {ServiceStatus.NOT_CONFIGURED}
logger = logging.getLogger(__name__)


@dataclass
class CacheEntry:
    expires_at: float
    response: CheckResponse


class BuyerChecker:
    def __init__(
        self,
        blackbox: BuyerServiceAdapter,
        blackpost: BuyerServiceAdapter,
        cache_ttl_seconds: int,
        max_cache_entries: int = 500,
    ) -> None:
        self.blackbox = blackbox
        self.blackpost = blackpost
        self.cache_ttl_seconds = cache_ttl_seconds
        self.max_cache_entries = max_cache_entries
        self._cache: dict[str, CacheEntry] = {}
        self._in_flight: dict[str, asyncio.Task[CheckResponse]] = {}
        self._cache_lock = asyncio.Lock()

    async def check(
        self,
        phone: str,
        force: bool = False,
        services: EnabledServices | None = None,
    ) -> CheckResponse:
        enabled = services or EnabledServices()
        if force:
            return await self._check_services(phone, enabled)

        cached = await self._get_cached(phone, enabled)
        if cached:
            return cached

        key = self._cache_key(phone, enabled)
        async with self._cache_lock:
            task = self._in_flight.get(key)
            if task is None:
                task = asyncio.create_task(self._check_services(phone, enabled))
                self._in_flight[key] = task
                task.add_done_callback(lambda completed, cache_key=key: self._discard_in_flight(cache_key, completed))

        try:
            return await asyncio.shield(task)
        finally:
            if task.done():
                async with self._cache_lock:
                    if self._in_flight.get(key) is task:
                        self._in_flight.pop(key, None)

    async def _check_services(self, phone: str, enabled: EnabledServices) -> CheckResponse:
        """Runs enabled providers independently and composes their result."""

        blackbox_result, blackpost_result = await asyncio.gather(
            self._safe_check(self.blackbox, "BlackBox", phone) if enabled.blackbox
            else self._disabled_result("BlackBox"),
            self._safe_check(self.blackpost, "BlackPost", phone) if enabled.blackpost
            else self._disabled_result("BlackPost"),
        )
        response = CheckResponse(
            phone_masked=mask_phone(phone),
            blackbox=blackbox_result,
            blackpost=blackpost_result,
            partial=(
                (enabled.blackbox and blackbox_result.status not in SUCCESS_STATUSES)
                or (enabled.blackpost and blackpost_result.status not in SUCCESS_STATUSES)
            ),
        )
        await self._set_cached(phone, enabled, response)
        return response

    @staticmethod
    async def _disabled_result(name: str) -> ServiceResult:
        return ServiceResult(status=ServiceStatus.NOT_CONFIGURED, message=f"{name} вимкнено в налаштуваннях")

    async def _safe_check(
        self,
        adapter: BuyerServiceAdapter,
        name: str,
        phone: str,
    ) -> ServiceResult:
        try:
            return await adapter.check(phone)
        except Exception:
            logger.exception("Unexpected %s adapter failure", name)
            return ServiceResult(
                status=ServiceStatus.ERROR,
                message=f"Неочікувана помилка адаптера {name}",
                error_code="UNEXPECTED_ADAPTER_ERROR",
                retryable=True,
            )

    async def _get_cached(self, phone: str, services: EnabledServices) -> CheckResponse | None:
        if not self.cache_ttl_seconds:
            return None
        async with self._cache_lock:
            key = self._cache_key(phone, services)
            entry = self._cache.get(key)
            if not entry:
                return None
            if entry.expires_at <= time.monotonic():
                self._cache.pop(key, None)
                return None
            return entry.response

    async def _set_cached(self, phone: str, services: EnabledServices, response: CheckResponse) -> None:
        if not self.cache_ttl_seconds or not self._is_cacheable(response, services):
            return
        async with self._cache_lock:
            now = time.monotonic()
            expired = [key for key, entry in self._cache.items() if entry.expires_at <= now]
            for key in expired:
                self._cache.pop(key, None)
            if self.max_cache_entries > 0 and len(self._cache) >= self.max_cache_entries:
                oldest_key = min(self._cache, key=lambda key: self._cache[key].expires_at)
                self._cache.pop(oldest_key, None)
            self._cache[self._cache_key(phone, services)] = CacheEntry(
                expires_at=now + self.cache_ttl_seconds,
                response=response,
            )

    @staticmethod
    def _is_cacheable(response: CheckResponse, services: EnabledServices) -> bool:
        return (
            (not services.blackbox or response.blackbox.status in CACHEABLE_STATUSES)
            and (not services.blackpost or response.blackpost.status in CACHEABLE_STATUSES)
        )

    @staticmethod
    def _cache_key(phone: str, services: EnabledServices) -> str:
        return f"{phone}:{int(services.blackbox)}{int(services.blackpost)}"

    def _discard_in_flight(self, key: str, task: asyncio.Task[CheckResponse]) -> None:
        if self._in_flight.get(key) is task:
            self._in_flight.pop(key, None)

    async def clear_cache(self) -> None:
        async with self._cache_lock:
            self._cache.clear()
