from pathlib import Path

import httpx
import pytest

from app.core.config import Settings
from app.main import create_app


async def test_healthz_returns_ok() -> None:
    app = create_app(Settings(ENVIRONMENT="test", DEV_AUTO_PROVISION_ACTIVE_PROFILE=False))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_not_found_uses_standard_error_envelope() -> None:
    app = create_app(Settings(ENVIRONMENT="test", DEV_AUTO_PROVISION_ACTIVE_PROFILE=False))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/does-not-exist")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "not_found",
            "message": "Not Found",
            "details": None,
        }
    }


def test_production_rejects_dev_auto_provision() -> None:
    with pytest.raises(ValueError, match="DEV_AUTO_PROVISION_ACTIVE_PROFILE"):
        Settings(ENVIRONMENT="production", DEV_AUTO_PROVISION_ACTIVE_PROFILE=True)


def test_settings_defaults(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    for key in (
        "ENVIRONMENT",
        "DAILY_SCAN_LIMIT",
        "GLOBAL_DAILY_SCAN_LIMIT",
        "DEV_AUTO_PROVISION_ACTIVE_PROFILE",
        "CORS_ORIGINS",
    ):
        monkeypatch.delenv(key, raising=False)

    settings = Settings()
    assert settings.DAILY_SCAN_LIMIT == 15
    assert settings.GLOBAL_DAILY_SCAN_LIMIT == 100
    assert settings.DEV_AUTO_PROVISION_ACTIVE_PROFILE is False
    assert settings.cors_origins_list == ["http://localhost:3000"]
