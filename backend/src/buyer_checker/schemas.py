from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class ServiceStatus(StrEnum):
    FOUND = "found"
    NOT_FOUND = "not_found"
    NOT_CONFIGURED = "not_configured"
    UNAVAILABLE = "unavailable"
    RATE_LIMITED = "rate_limited"
    UNAUTHORIZED = "unauthorized"
    INVALID_RESPONSE = "invalid_response"
    ERROR = "error"


class EnabledServices(BaseModel):
    blackbox: bool = True
    blackpost: bool = True


class CheckRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    phone: str = Field(min_length=7, max_length=40)
    force: bool = False
    services: EnabledServices = Field(default_factory=EnabledServices)


class ServiceResult(BaseModel):
    """Normalized provider result with optional machine-readable diagnostics."""

    status: ServiceStatus
    message: str
    error_code: str | None = Field(default=None, max_length=120)
    http_status: int | None = Field(default=None, ge=100, le=599)
    retryable: bool | None = None
    reports_count: int | None = None
    risk_score: int | None = Field(default=None, ge=0, le=100)
    risk_level: str | None = None
    recommendation: str | None = None
    categories: list[str] = Field(default_factory=list)
    unique_sellers: int | None = Field(default=None, ge=0)
    last_report_date: str | None = None
    buyer_status: str | None = None
    queries_remaining: int | None = Field(default=None, ge=0)


class CheckResponse(BaseModel):
    """Combined result returned to the browser extension."""

    phone_masked: str
    blackbox: ServiceResult
    blackpost: ServiceResult
    partial: bool


class HealthServices(BaseModel):
    blackbox_configured: bool
    blackpost_configured: bool


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str
    services: HealthServices


class SecretsUpdateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    blackpost_api_key: str | None = Field(default=None, min_length=8, max_length=512)
    blackbox_api_key: str | None = Field(default=None, min_length=8, max_length=512)


class SecretsUpdateResponse(BaseModel):
    status: str = "ok"
    services: HealthServices
