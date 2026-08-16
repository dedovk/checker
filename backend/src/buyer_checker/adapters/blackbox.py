from __future__ import annotations

import json
import time
from collections.abc import Callable, Mapping, Sequence

import httpx

from buyer_checker.adapters.base import BuyerServiceAdapter
from buyer_checker.adapters.parsing import optional_int
from buyer_checker.adapters.rate_limit import retry_after_seconds
from buyer_checker.schemas import ServiceResult, ServiceStatus

ERROR_MESSAGES: dict[int, tuple[ServiceStatus, str]] = {
    101: (ServiceStatus.ERROR, "BlackBox відхилив параметри запиту"),
    102: (ServiceStatus.UNAUTHORIZED, "BlackBox відхилив API-ключ"),
    103: (ServiceStatus.ERROR, "BlackBox не отримав телефон для перевірки"),
    104: (ServiceStatus.RATE_LIMITED, "Ліміт перевірок BlackBox вичерпано"),
    105: (ServiceStatus.UNAVAILABLE, "BlackBox повернув серверну помилку"),
}


class BlackBoxAdapter(BuyerServiceAdapter):
    """Checks a normalized buyer phone through the documented BlackBox API."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        api_url: str,
        api_key: str | None,
        monotonic: Callable[[], float] = time.monotonic,
        wall_time: Callable[[], float] = time.time,
    ) -> None:
        super().__init__(client)
        self.api_url = api_url
        self.api_key = api_key
        self._monotonic = monotonic
        self._wall_time = wall_time
        self._rate_limited_until = 0.0

    @property
    def configured(self) -> bool:
        return bool(self.api_url and self.api_key)

    async def check(self, phone: str) -> ServiceResult:
        """Returns a normalized BlackBox result without exposing provider payloads."""
        if not self.configured:
            return ServiceResult(
                status=ServiceStatus.NOT_CONFIGURED,
                message="BlackBox API ще не налаштований",
            )

        remaining = self._rate_limited_until - self._monotonic()
        if remaining > 0:
            return ServiceResult(
                status=ServiceStatus.RATE_LIMITED,
                message="BlackBox тимчасово обмежив часті запити",
                http_status=429,
                retryable=True,
            )

        request_data = {
            "id": str(time.time_ns()),
            "params": {
                "phonenumber": _local_phone(phone),
                "api_key": self.api_key,
            },
        }

        try:
            response = await self.client.get(
                self.api_url,
                params={"data": json.dumps(request_data, ensure_ascii=False, separators=(",", ":"))},
            )
        except httpx.TimeoutException:
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackBox не відповів вчасно",
                error_code="TIMEOUT",
                retryable=True,
            )
        except httpx.NetworkError:
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackBox тимчасово недоступний",
                error_code="NETWORK_ERROR",
                retryable=True,
            )

        if response.status_code == 429:
            retry_seconds = retry_after_seconds(response.headers.get("Retry-After"), self._wall_time())
            self._rate_limited_until = self._monotonic() + retry_seconds
            return ServiceResult(
                status=ServiceStatus.RATE_LIMITED,
                message="BlackBox тимчасово обмежив часті запити",
                http_status=429,
                retryable=True,
            )
        if response.status_code in {401, 403}:
            return ServiceResult(
                status=ServiceStatus.UNAUTHORIZED,
                message="BlackBox відхилив API-ключ",
                http_status=response.status_code,
                retryable=False,
            )
        if response.status_code >= 500:
            return ServiceResult(
                status=ServiceStatus.UNAVAILABLE,
                message="BlackBox повернув серверну помилку",
                http_status=response.status_code,
                retryable=True,
            )
        if response.is_error:
            return ServiceResult(
                status=ServiceStatus.ERROR,
                message="BlackBox повернув HTTP-помилку",
                http_status=response.status_code,
                retryable=False,
            )

        try:
            payload = response.json()
        except ValueError:
            return ServiceResult(
                status=ServiceStatus.INVALID_RESPONSE,
                message="BlackBox повернув невідому відповідь",
                error_code="INVALID_RESPONSE",
                retryable=True,
            )

        result = _parse_blackbox_payload(payload)
        if result.status == ServiceStatus.RATE_LIMITED:
            self._rate_limited_until = self._monotonic() + 60
        return result


def _parse_blackbox_payload(payload: object) -> ServiceResult:
    if not isinstance(payload, Mapping):
        return _invalid_response()

    error = payload.get("error")
    if isinstance(error, Mapping):
        code = optional_int(error.get("code"))
        if code in ERROR_MESSAGES:
            status, message = ERROR_MESSAGES[code]
            return ServiceResult(
                status=status,
                message=message,
                error_code=str(code),
                retryable=code in {104, 105},
            )
        return ServiceResult(
            status=ServiceStatus.ERROR,
            message="BlackBox повернув невідому API-помилку",
            error_code=str(code) if code is not None else "UNKNOWN_API_ERROR",
            retryable=False,
        )

    if payload.get("success") is not True:
        return _invalid_response()

    queries_remaining = optional_int(payload.get("count_query"), minimum=0)
    if "data" not in payload or payload.get("data") is None:
        return ServiceResult(
            status=ServiceStatus.NOT_FOUND,
            message="Записів не знайдено",
            reports_count=0,
            queries_remaining=queries_remaining,
        )

    data = payload.get("data")
    reports_count = _reports_count(data)
    if reports_count == 0:
        return ServiceResult(
            status=ServiceStatus.NOT_FOUND,
            message="Записів не знайдено",
            reports_count=0,
            queries_remaining=queries_remaining,
        )
    if reports_count is None:
        return _invalid_response()
    return ServiceResult(
        status=ServiceStatus.FOUND,
        message=_found_message(reports_count),
        reports_count=reports_count,
        risk_level=_risk_level(reports_count),
        recommendation=_recommendation(reports_count),
        queries_remaining=queries_remaining,
    )


def _local_phone(phone: str) -> str:
    digits = "".join(character for character in phone if character.isdigit())
    return f"0{digits[3:]}" if len(digits) == 12 and digits.startswith("380") else digits


def _reports_count(data: object) -> int | None:
    if isinstance(data, Mapping):
        if not data:
            return 0
        for field in ("reports_count", "count", "total"):
            value = optional_int(data.get(field), minimum=0)
            if value is not None:
                return value
        # The live API returns complaints as an object keyed by report ID.
        if data and all(isinstance(value, Mapping) for value in data.values()):
            return len(data)
        return None
    if isinstance(data, Sequence) and not isinstance(data, (str, bytes, bytearray)):
        return len(data)
    return None


def _found_message(reports_count: int | None) -> str:
    if reports_count is None:
        return "Клієнта знайдено у BlackBox"
    return f"Підтверджено невикупів: {reports_count}"


def _risk_level(reports_count: int | None) -> str | None:
    if reports_count is None or reports_count <= 0:
        return None
    if reports_count >= 3:
        return "Систематичні невикупи"
    if reports_count == 2:
        return "Повторні невикупи"
    return "Один підтверджений невикуп"


def _recommendation(reports_count: int | None) -> str | None:
    if reports_count is None or reports_count <= 0:
        return None
    if reports_count >= 3:
        return "require_prepayment"
    if reports_count == 2:
        return "prepayment_required"
    return "consider_prepayment"


def _invalid_response() -> ServiceResult:
    return ServiceResult(
        status=ServiceStatus.INVALID_RESPONSE,
        message="BlackBox повернув невідому відповідь",
        error_code="INVALID_RESPONSE",
        retryable=True,
    )
