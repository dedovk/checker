from __future__ import annotations

import math
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass

import httpx

from buyer_checker.adapters.base import BuyerServiceAdapter
from buyer_checker.adapters.parsing import optional_int, optional_text, text_list
from buyer_checker.adapters.rate_limit import retry_after_seconds
from buyer_checker.schemas import ServiceResult, ServiceStatus


@dataclass(frozen=True)
class ProviderError:
    """Safe machine-readable details extracted from a BlackPost error."""

    code: str | None


class BlackPostAdapter(BuyerServiceAdapter):
    """Checks a buyer through BlackPost and normalizes provider responses."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        api_key: str | None,
        monotonic: Callable[[], float] = time.monotonic,
    ) -> None:
        super().__init__(client)
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self._monotonic = monotonic
        self._rate_limited_until = 0.0

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    async def check(self, phone: str) -> ServiceResult:
        """Returns a structured BlackPost result for one normalized phone."""
        if not self.configured:
            return ServiceResult(status=ServiceStatus.NOT_CONFIGURED, message="API-ключ BlackPost не налаштований")

        remaining = self._rate_limited_until - self._monotonic()
        if remaining > 0:
            return _rate_limited_result(remaining)

        try:
            response = await self.client.get(
                f"{self.base_url}/check",
                params={"phone": phone},
                headers={"X-API-Key": self.api_key},
            )
        except httpx.TimeoutException:
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackPost не відповів вчасно",
                error_code="TIMEOUT",
                retryable=True,
            )
        except httpx.NetworkError:
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackPost тимчасово недоступний",
                error_code="NETWORK_ERROR",
                retryable=True,
            )

        if response.status_code == 429:
            retry_seconds = retry_after_seconds(response.headers.get("Retry-After"))
            self._rate_limited_until = self._monotonic() + retry_seconds
            return _rate_limited_result(retry_seconds, http_status=429)
        if response.status_code in {401, 403}:
            return ServiceResult(
                status=ServiceStatus.UNAUTHORIZED,
                message="BlackPost відхилив API-ключ",
                http_status=response.status_code,
                retryable=False,
            )
        if response.status_code >= 500:
            provider_error = _parse_blackpost_error(response)
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackPost повернув серверну помилку",
                error_code=provider_error.code,
                http_status=response.status_code,
                retryable=True,
            )
        if response.status_code in {400, 422}:
            provider_error = _parse_blackpost_error(response)
            return ServiceResult(
                status=ServiceStatus.ERROR,
                message="BlackPost відхилив параметри запиту",
                error_code=provider_error.code,
                http_status=response.status_code,
                retryable=False,
            )
        if response.is_error:
            provider_error = _parse_blackpost_error(response)
            return ServiceResult(
                status=ServiceStatus.ERROR,
                message="BlackPost повернув HTTP-помилку",
                error_code=provider_error.code,
                http_status=response.status_code,
                retryable=False,
            )

        try:
            payload = response.json()
        except ValueError:
            return _invalid_response()

        if not isinstance(payload, Mapping) or not isinstance(payload.get("found"), bool):
            return _invalid_response()

        if payload["found"] is False:
            return ServiceResult(status=ServiceStatus.NOT_FOUND, message="Записів не знайдено", reports_count=0)

        buyer = payload.get("buyer")
        if not isinstance(buyer, Mapping):
            return _invalid_response()
        return ServiceResult(
            status=ServiceStatus.FOUND,
            message="Клієнта знайдено у BlackPost",
            reports_count=optional_int(buyer.get("total_reports"), minimum=0),
            risk_score=optional_int(buyer.get("risk_score"), minimum=0, maximum=100),
            risk_level=optional_text(buyer.get("risk_level_ua") or buyer.get("risk_level")),
            recommendation=optional_text(payload.get("recommendation")),
            categories=text_list(buyer.get("categories")),
            unique_sellers=optional_int(buyer.get("unique_sellers"), minimum=0),
            last_report_date=optional_text(buyer.get("last_report_date")),
            buyer_status=optional_text(buyer.get("status")),
        )


def _rate_limited_result(seconds: float, http_status: int | None = None) -> ServiceResult:
    return ServiceResult(
        status=ServiceStatus.RATE_LIMITED,
        message=f"BlackPost тимчасово обмежив запити. Наступна спроба приблизно через {_format_duration(seconds)}",
        http_status=http_status,
        retryable=True,
    )


def _format_duration(seconds: float) -> str:
    total_minutes = max(1, math.ceil(seconds / 60))
    hours, minutes = divmod(total_minutes, 60)
    if hours and minutes:
        return f"{hours} год {minutes} хв"
    if hours:
        return f"{hours} год"
    return f"{minutes} хв"


def _parse_blackpost_error(response: httpx.Response) -> ProviderError:
    try:
        payload = response.json()
    except ValueError:
        return ProviderError(code=None)
    if not isinstance(payload, Mapping):
        return ProviderError(code=None)
    candidates = [payload.get("code"), payload.get("error_code")]
    error = payload.get("error")
    if isinstance(error, Mapping):
        candidates.insert(0, error.get("code"))
    for value in candidates:
        if isinstance(value, (str, int)) and str(value).strip():
            return ProviderError(code=str(value).strip()[:120])
    return ProviderError(code=None)


def _invalid_response() -> ServiceResult:
    return ServiceResult(
        status=ServiceStatus.INVALID_RESPONSE,
        message="BlackPost повернув невідому відповідь",
        error_code="INVALID_RESPONSE",
        retryable=True,
    )
