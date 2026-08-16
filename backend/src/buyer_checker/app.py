from __future__ import annotations

from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, HTTPException, Response, status

from buyer_checker import __version__
from buyer_checker.adapters import BlackBoxAdapter, BlackPostAdapter
from buyer_checker.config import Settings, get_settings
from buyer_checker.schemas import (
    CheckRequest,
    CheckResponse,
    HealthResponse,
    HealthServices,
    SecretsUpdateRequest,
    SecretsUpdateResponse,
)
from buyer_checker.secrets_store import ensure_local_token, load_stored_secrets, set_secret
from buyer_checker.security import LocalSecurity
from buyer_checker.services import BuyerChecker, InvalidPhoneNumber, normalize_ukrainian_phone
from buyer_checker.setup_cli import validate_api_key


def create_app(settings: Settings | None = None) -> FastAPI:
    configured_settings = settings or get_settings()
    stored = load_stored_secrets()

    local_token = configured_settings.local_token or stored.local_token or ensure_local_token()
    blackbox_key = configured_settings.blackbox_api_key or stored.blackbox_api_key
    blackpost_key = configured_settings.blackpost_api_key or stored.blackpost_api_key

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        client = httpx.AsyncClient(
            timeout=httpx.Timeout(configured_settings.request_timeout_seconds),
            follow_redirects=False,
            headers={"User-Agent": f"BuyerChecker/{__version__}"},
        )
        blackbox = BlackBoxAdapter(
            client=client,
            api_url=configured_settings.blackbox_api_url,
            api_key=blackbox_key,
        )
        blackpost = BlackPostAdapter(
            client=client,
            base_url=configured_settings.blackpost_base_url,
            api_key=blackpost_key,
        )
        app.state.buyer_checker = BuyerChecker(
            blackbox=blackbox,
            blackpost=blackpost,
            cache_ttl_seconds=configured_settings.cache_ttl_seconds,
        )
        app.state.services = HealthServices(
            blackbox_configured=blackbox.configured,
            blackpost_configured=blackpost.configured,
        )
        app.state.blackbox = blackbox
        app.state.blackpost = blackpost
        yield
        await client.aclose()

    app = FastAPI(
        title="Buyer Checker Local API",
        version=__version__,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    security = LocalSecurity(
        local_token=local_token,
        extension_id=configured_settings.extension_id,
        requests_per_minute=configured_settings.requests_per_minute,
    )

    @app.middleware("http")
    async def add_security_headers(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    @app.get("/health", response_model=HealthResponse)
    async def health() -> HealthResponse:
        return HealthResponse(
            version=__version__,
            services=app.state.services,
        )

    @app.get(
        "/v1/health",
        response_model=HealthResponse,
        dependencies=[Depends(security.authorize)],
    )
    async def authenticated_health() -> HealthResponse:
        return HealthResponse(
            version=__version__,
            services=app.state.services,
        )

    @app.put(
        "/v1/settings/api-keys",
        response_model=SecretsUpdateResponse,
        dependencies=[Depends(security.authorize)],
    )
    async def update_api_keys(payload: SecretsUpdateRequest) -> SecretsUpdateResponse:
        if payload.blackpost_api_key is None and payload.blackbox_api_key is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Введіть хоча б один API-ключ",
            )

        try:
            if payload.blackpost_api_key is not None:
                blackpost_key = validate_api_key(payload.blackpost_api_key, "BlackPost")
                set_secret("blackpost_api_key", blackpost_key)
                app.state.blackpost.api_key = blackpost_key

            if payload.blackbox_api_key is not None:
                blackbox_key = validate_api_key(payload.blackbox_api_key, "BlackBox")
                set_secret("blackbox_api_key", blackbox_key)
                app.state.blackbox.api_key = blackbox_key
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

        await app.state.buyer_checker.clear_cache()
        app.state.services = HealthServices(
            blackbox_configured=app.state.blackbox.configured,
            blackpost_configured=app.state.blackpost.configured,
        )
        return SecretsUpdateResponse(services=app.state.services)

    @app.post(
        "/v1/check",
        response_model=CheckResponse,
        dependencies=[Depends(security.authorize)],
    )
    async def check_buyer(payload: CheckRequest, response: Response) -> CheckResponse:
        try:
            phone = normalize_ukrainian_phone(payload.phone)
        except InvalidPhoneNumber as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

        result = await app.state.buyer_checker.check(
            phone,
            force=payload.force,
            services=payload.services,
        )
        if result.partial:
            response.status_code = status.HTTP_207_MULTI_STATUS
        return result

    return app


app = create_app()
