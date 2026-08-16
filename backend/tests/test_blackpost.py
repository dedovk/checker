import httpx
import pytest
import respx

from buyer_checker.adapters.blackpost import BlackPostAdapter
from buyer_checker.schemas import ServiceStatus


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_found() -> None:
    route = respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(
            200,
            json={
                "found": True,
                "buyer": {
                    "risk_score": 65,
                    "risk_level": "high",
                    "total_reports": 3,
                    "unique_sellers": 2,
                    "last_report_date": "2026-08-07",
                    "categories": ["non_pickup"],
                    "status": "active",
                },
                "recommendation": "prepayment_required",
            },
        )
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret")
        result = await adapter.check("380971234567")

    assert route.called
    request = route.calls.last.request
    assert request.headers["X-API-Key"] == "secret"
    assert "Authorization" not in request.headers
    assert result.status == ServiceStatus.FOUND
    assert result.risk_score == 65
    assert result.reports_count == 3
    assert result.unique_sellers == 2
    assert result.last_report_date == "2026-08-07"
    assert result.categories == ["non_pickup"]
    assert result.buyer_status == "active"


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_not_found() -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(200, json={"found": False, "buyer": None})
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret")
        result = await adapter.check("380971234567")

    assert result.status == ServiceStatus.NOT_FOUND
    assert result.reports_count == 0


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_exposes_validation_code_without_provider_text() -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(
            400,
            json={"code": "PHONE_INVALID", "error": "Невірний формат номера", "detail": "Очікується 380XXXXXXXXX"},
        )
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret")
        result = await adapter.check("380971234567")

    assert result.status == ServiceStatus.ERROR
    assert result.message == "BlackPost відхилив параметри запиту"
    assert result.error_code == "PHONE_INVALID"
    assert result.http_status == 400
    assert result.retryable is False


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_describes_temporary_rate_limit() -> None:
    route = respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(429, headers={"Retry-After": "30"})
    )
    now = 1000.0
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(
            client,
            "https://blackpost.example/api/v1",
            "secret",
            monotonic=lambda: now,
        )
        result = await adapter.check("380971234567")
        repeated = await adapter.check("380501234567")

    assert result.status == ServiceStatus.RATE_LIMITED
    assert result.http_status == 429
    assert result.retryable is True
    assert "тимчасово" in result.message
    assert "1 хв" in result.message
    assert repeated.status == ServiceStatus.RATE_LIMITED
    assert route.call_count == 1


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_formats_long_retry_after() -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(429, headers={"Retry-After": "52073"})
    )
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret")
        result = await adapter.check("380971234567")

    assert "14 год 28 хв" in result.message


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload",
    [
        {"found": "false", "buyer": None},
        {"found": True, "buyer": "invalid"},
    ],
)
@respx.mock
async def test_blackpost_rejects_malformed_success_payload(payload: object) -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(return_value=httpx.Response(200, json=payload))
    async with httpx.AsyncClient() as client:
        adapter = BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret")
        result = await adapter.check("380971234567")

    assert result.status == ServiceStatus.INVALID_RESPONSE
    assert result.error_code == "INVALID_RESPONSE"


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_exposes_server_http_status_and_provider_code() -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(
        return_value=httpx.Response(502, json={"error": {"code": "UPSTREAM_FAILED"}})
    )
    async with httpx.AsyncClient() as client:
        result = await BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret").check("380971234567")

    assert result.status == ServiceStatus.UNAVAILABLE
    assert result.error_code == "UPSTREAM_FAILED"
    assert result.http_status == 502
    assert result.retryable is True


@pytest.mark.asyncio
@respx.mock
async def test_blackpost_exposes_timeout() -> None:
    respx.get("https://blackpost.example/api/v1/check").mock(side_effect=httpx.ReadTimeout("slow upstream"))
    async with httpx.AsyncClient() as client:
        result = await BlackPostAdapter(client, "https://blackpost.example/api/v1", "secret").check("380971234567")

    assert result.status == ServiceStatus.UNAVAILABLE
    assert result.error_code == "TIMEOUT"
    assert result.retryable is True
