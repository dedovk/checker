import json

import httpx
import pytest
import respx

from buyer_checker.adapters.blackbox import BlackBoxAdapter
from buyer_checker.schemas import ServiceStatus


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_found_uses_documented_contract() -> None:
    route = respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(
            200,
            json={
                "success": True,
                "request_id": "1001",
                "data": [{"private": "not exposed"}, {"private": "not exposed"}],
                "count_query": 73,
            },
        )
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key")
        result = await adapter.check("380971234567")

    sent = json.loads(route.calls.last.request.url.params["data"])
    assert sent["params"]["phonenumber"] == "0971234567"
    assert sent["params"]["api_key"] == "secret-key"
    assert sent["id"]
    assert result.status == ServiceStatus.FOUND
    assert result.reports_count == 2
    assert result.queries_remaining == 73


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_maps_live_report_object_to_specific_rating() -> None:
    respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(
            200,
            json={
                "success": True,
                "data": {
                    "228779": {"private": "not exposed"},
                    "228780": {"private": "not exposed"},
                    "228781": {"private": "not exposed"},
                },
                "count_query": 70,
            },
        )
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key")
        result = await adapter.check("380971234567")

    assert result.reports_count == 3
    assert result.message == "Підтверджено невикупів: 3"
    assert result.risk_level == "Систематичні невикупи"
    assert result.recommendation == "require_prepayment"


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_not_found_when_success_has_no_data() -> None:
    respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(
            200,
            json={"success": True, "request_id": "1001", "count_query": "72"},
        )
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key")
        result = await adapter.check("380971234567")

    assert result.status == ServiceStatus.NOT_FOUND
    assert result.reports_count == 0
    assert result.queries_remaining == 72


@pytest.mark.asyncio
@pytest.mark.parametrize("data", [[], {}])
@respx.mock
async def test_blackbox_empty_data_is_not_a_negative_report(data: object) -> None:
    respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(200, json={"success": True, "data": data, "count_query": 71})
    )
    async with httpx.AsyncClient() as client:
        result = await BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key").check("380971234567")

    assert result.status == ServiceStatus.NOT_FOUND
    assert result.reports_count == 0
    assert result.risk_level is None
    assert result.recommendation is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("code", "expected_status"),
    [
        (101, ServiceStatus.ERROR),
        (102, ServiceStatus.UNAUTHORIZED),
        (103, ServiceStatus.ERROR),
        (104, ServiceStatus.RATE_LIMITED),
        (105, ServiceStatus.UNAVAILABLE),
    ],
)
@respx.mock
async def test_blackbox_documented_errors(code: int, expected_status: ServiceStatus) -> None:
    respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(200, json={"error": {"code": code, "message": "error"}})
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key")
        result = await adapter.check("380971234567")

    assert result.status == expected_status
    assert result.error_code == str(code)
    assert result.retryable is (code in {104, 105})


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_exposes_exact_http_status() -> None:
    respx.get("https://blackbox.example/api").mock(return_value=httpx.Response(503))
    async with httpx.AsyncClient() as client:
        result = await BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key").check("380971234567")

    assert result.status == ServiceStatus.UNAVAILABLE
    assert result.http_status == 503
    assert result.error_code is None
    assert result.retryable is True


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_exposes_timeout_without_http_status() -> None:
    respx.get("https://blackbox.example/api").mock(side_effect=httpx.ReadTimeout("slow upstream"))
    async with httpx.AsyncClient() as client:
        result = await BlackBoxAdapter(client, "https://blackbox.example/api", "secret-key").check("380971234567")

    assert result.status == ServiceStatus.UNAVAILABLE
    assert result.error_code == "TIMEOUT"
    assert result.http_status is None
    assert result.retryable is True


@pytest.mark.asyncio
@respx.mock
async def test_blackbox_honors_rate_limit_cooldown() -> None:
    route = respx.get("https://blackbox.example/api").mock(
        return_value=httpx.Response(429, headers={"Retry-After": "30"})
    )
    now = 1000.0
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(
            client,
            "https://blackbox.example/api",
            "secret-key",
            monotonic=lambda: now,
        )
        first = await adapter.check("380971234567")
        repeated = await adapter.check("380501234567")

    assert first.status == ServiceStatus.RATE_LIMITED
    assert repeated.status == ServiceStatus.RATE_LIMITED
    assert repeated.http_status == 429
    assert route.call_count == 1


@pytest.mark.asyncio
async def test_blackbox_not_configured() -> None:
    async with httpx.AsyncClient() as client:
        adapter = BlackBoxAdapter(client, "https://blackbox.example/api", None)
        result = await adapter.check("380971234567")

    assert result.status == ServiceStatus.NOT_CONFIGURED
