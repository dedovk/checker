import asyncio
from typing import cast

import pytest

from buyer_checker.adapters.base import BuyerServiceAdapter
from buyer_checker.schemas import ServiceResult, ServiceStatus
from buyer_checker.services.buyer_checker import BuyerChecker


class ResultAdapter:
    """Minimal deterministic adapter used to verify result aggregation."""

    def __init__(self, result: ServiceResult) -> None:
        self.result = result

    async def check(self, _phone: str) -> ServiceResult:
        return self.result


class BlockingAdapter(ResultAdapter):
    def __init__(self, result: ServiceResult, gate: asyncio.Event) -> None:
        super().__init__(result)
        self.gate = gate
        self.calls = 0

    async def check(self, _phone: str) -> ServiceResult:
        self.calls += 1
        await self.gate.wait()
        return self.result


@pytest.mark.asyncio
async def test_conflicting_sources_remain_independent() -> None:
    found = ServiceResult(status=ServiceStatus.FOUND, message="Знайдено", reports_count=2)
    absent = ServiceResult(status=ServiceStatus.NOT_FOUND, message="Не знайдено", reports_count=0)
    checker = BuyerChecker(
        cast(BuyerServiceAdapter, ResultAdapter(found)),
        cast(BuyerServiceAdapter, ResultAdapter(absent)),
        cache_ttl_seconds=0,
    )

    result = await checker.check("380971234567")

    assert result.blackbox.status == ServiceStatus.FOUND
    assert result.blackpost.status == ServiceStatus.NOT_FOUND
    assert result.partial is False


@pytest.mark.asyncio
async def test_unavailable_source_keeps_other_source_result() -> None:
    unavailable = ServiceResult(
        status=ServiceStatus.UNAVAILABLE,
        message="Timeout",
        error_code="TIMEOUT",
        retryable=True,
    )
    absent = ServiceResult(status=ServiceStatus.NOT_FOUND, message="Не знайдено", reports_count=0)
    checker = BuyerChecker(
        cast(BuyerServiceAdapter, ResultAdapter(unavailable)),
        cast(BuyerServiceAdapter, ResultAdapter(absent)),
        cache_ttl_seconds=0,
    )

    result = await checker.check("380971234567")

    assert result.blackbox.error_code == "TIMEOUT"
    assert result.blackpost.status == ServiceStatus.NOT_FOUND
    assert result.partial is True


@pytest.mark.asyncio
async def test_concurrent_checks_share_provider_requests() -> None:
    gate = asyncio.Event()
    absent = ServiceResult(status=ServiceStatus.NOT_FOUND, message="Не знайдено", reports_count=0)
    blackbox = BlockingAdapter(absent, gate)
    blackpost = BlockingAdapter(absent, gate)
    checker = BuyerChecker(
        cast(BuyerServiceAdapter, blackbox),
        cast(BuyerServiceAdapter, blackpost),
        cache_ttl_seconds=300,
    )

    first = asyncio.create_task(checker.check("380971234567"))
    second = asyncio.create_task(checker.check("380971234567"))
    await asyncio.sleep(0)
    gate.set()
    await asyncio.gather(first, second)

    assert blackbox.calls == 1
    assert blackpost.calls == 1


@pytest.mark.asyncio
async def test_temporary_errors_are_not_cached() -> None:
    timeout = ServiceResult(
        status=ServiceStatus.UNAVAILABLE,
        message="Timeout",
        error_code="TIMEOUT",
        retryable=True,
    )
    blackbox = ResultAdapter(timeout)
    blackpost = ResultAdapter(ServiceResult(status=ServiceStatus.NOT_FOUND, message="Не знайдено"))
    checker = BuyerChecker(
        cast(BuyerServiceAdapter, blackbox),
        cast(BuyerServiceAdapter, blackpost),
        cache_ttl_seconds=300,
    )

    first = await checker.check("380971234567")
    blackbox.result = ServiceResult(status=ServiceStatus.NOT_FOUND, message="Відновлено")
    second = await checker.check("380971234567")

    assert first.blackbox.status == ServiceStatus.UNAVAILABLE
    assert second.blackbox.status == ServiceStatus.NOT_FOUND
