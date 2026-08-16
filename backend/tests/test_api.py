from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from buyer_checker.app import create_app
from buyer_checker.config import Settings


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(
        "buyer_checker.app.load_stored_secrets",
        lambda: type(
            "Secrets",
            (),
            {"local_token": None, "blackbox_api_key": None, "blackpost_api_key": None},
        )(),
    )
    app = create_app(Settings(local_token="local-test-token", cache_ttl_seconds=0))
    with TestClient(app) as test_client:
        yield test_client


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_authenticated_health_validates_token(client: TestClient) -> None:
    rejected = client.get("/v1/health")
    accepted = client.get(
        "/v1/health",
        headers={"Authorization": "Bearer local-test-token"},
    )
    assert rejected.status_code == 401
    assert accepted.status_code == 200


def test_check_requires_token(client: TestClient) -> None:
    response = client.post("/v1/check", json={"phone": "0971234567", "marketplace": "prom"})
    assert response.status_code == 401


def test_check_returns_partial_when_services_not_configured(client: TestClient) -> None:
    response = client.post(
        "/v1/check",
        headers={"Authorization": "Bearer local-test-token"},
        json={"phone": "0971234567", "marketplace": "prom"},
    )
    assert response.status_code == 207
    payload = response.json()
    assert payload["phone_masked"] == "097***4567"
    assert payload["blackbox"]["status"] == "not_configured"
    assert payload["blackpost"]["status"] == "not_configured"


def test_check_can_disable_one_external_service(client: TestClient) -> None:
    response = client.post(
        "/v1/check",
        headers={"Authorization": "Bearer local-test-token"},
        json={"phone": "0971234567", "services": {"blackbox": False, "blackpost": True}},
    )
    assert response.status_code == 207
    payload = response.json()
    assert payload["blackbox"]["message"] == "BlackBox вимкнено в налаштуваннях"


def test_api_keys_update_requires_local_token(client: TestClient) -> None:
    response = client.put(
        "/v1/settings/api-keys",
        json={"blackpost_api_key": "bg_abcdefgh123456"},
    )
    assert response.status_code == 401


def test_api_keys_update_applies_key_without_restart(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stored: dict[str, str] = {}
    monkeypatch.setattr("buyer_checker.app.set_secret", stored.__setitem__)

    response = client.put(
        "/v1/settings/api-keys",
        headers={"Authorization": "Bearer local-test-token"},
        json={"blackpost_api_key": "bg_abcdefgh123456"},
    )

    assert response.status_code == 200
    assert response.json()["services"]["blackpost_configured"] is True
    assert stored["blackpost_api_key"] == "bg_abcdefgh123456"


def test_api_keys_update_rejects_empty_payload(client: TestClient) -> None:
    response = client.put(
        "/v1/settings/api-keys",
        headers={"Authorization": "Bearer local-test-token"},
        json={},
    )
    assert response.status_code == 422


def test_blackbox_key_update_enables_documented_endpoint(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stored: dict[str, str] = {}
    monkeypatch.setattr("buyer_checker.app.set_secret", stored.__setitem__)

    response = client.put(
        "/v1/settings/api-keys",
        headers={"Authorization": "Bearer local-test-token"},
        json={"blackbox_api_key": "blackbox-secret-key"},
    )

    assert response.status_code == 200
    assert response.json()["services"]["blackbox_configured"] is True
    assert stored["blackbox_api_key"] == "blackbox-secret-key"
