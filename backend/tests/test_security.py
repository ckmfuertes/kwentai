import base64
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI

from app.core.config import Settings
from app.core.db import get_db_session
from app.core.security import JWKSCache
from app.main import create_app
from app.models.profile import Profile
from tests.conftest import (
    TEST_ISSUER,
    TEST_JWKS_URL,
    TEST_SUPABASE_URL,
    RSAKeyPair,
    generate_rsa_keypair,
    make_jwt,
)


class FakeProfileSession:
    def __init__(self, profiles: list[Profile] | None = None) -> None:
        self.profiles: dict[uuid.UUID, Profile] = {p.id: p for p in (profiles or [])}
        self.commits = 0

    async def get(self, model: type[Any], ident: uuid.UUID) -> Any:
        if model is Profile:
            return self.profiles.get(ident)
        return None

    async def execute(self, stmt: Any) -> None:
        params = stmt.compile().params
        profile_id = params["id"]
        email = params["email"]
        if profile_id not in self.profiles and all(
            p.email != email for p in self.profiles.values()
        ):
            self.profiles[profile_id] = Profile(
                id=profile_id,
                email=email,
                display_name=params.get("display_name"),
                default_payment_note=None,
                status=params.get("status", "pending"),
            )

    async def commit(self) -> None:
        self.commits += 1

    async def refresh(self, _instance: Any) -> None:
        return None


def _build_test_app(
    jwks_handler: Any,
    session: FakeProfileSession,
    *,
    dev_auto_provision: bool = False,
    refresh_cooldown_seconds: float = 30.0,
) -> FastAPI:
    app = create_app(
        Settings(
            ENVIRONMENT="test",
            SUPABASE_URL=TEST_SUPABASE_URL,
            DEV_AUTO_PROVISION_ACTIVE_PROFILE=dev_auto_provision,
        )
    )
    app.state.jwks_cache = JWKSCache(
        refresh_cooldown_seconds=refresh_cooldown_seconds,
        transport=httpx.MockTransport(jwks_handler),
    )

    async def override_db_session() -> Any:
        yield session

    app.dependency_overrides[get_db_session] = override_db_session
    return app


def _make_profile(
    *,
    user_id: uuid.UUID | None = None,
    email: str = "alice@example.com",
    display_name: str | None = "Alice",
    default_payment_note: str | None = "GCash 0917-000-0000",
    status: str = "active",
) -> Profile:
    return Profile(
        id=user_id if user_id is not None else uuid.uuid4(),
        email=email,
        display_name=display_name,
        default_payment_note=default_payment_note,
        status=status,
    )


async def test_valid_rs256_token_and_jwks_caching(rsa_keypair: RSAKeyPair) -> None:
    fetch_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal fetch_count
        assert str(request.url) == TEST_JWKS_URL
        fetch_count += 1
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile()
    app = _build_test_app(handler, FakeProfileSession([profile]))
    token = make_jwt(rsa_keypair, sub=profile.id, email=profile.email)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        first = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
        second = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert first.status_code == 200
    assert second.status_code == 200
    assert fetch_count == 1
    assert first.json() == {
        "id": str(profile.id),
        "email": profile.email,
        "display_name": "Alice",
        "default_payment_note": "GCash 0917-000-0000",
        "status": "active",
    }


async def test_valid_es256_token() -> None:
    private_key = ec.generate_private_key(ec.SECP256R1())
    numbers = private_key.public_key().public_numbers()
    jwk = {
        "kty": "EC",
        "crv": "P-256",
        "use": "sig",
        "alg": "ES256",
        "kid": "es256-kid-1",
        "x": base64.urlsafe_b64encode(numbers.x.to_bytes(32, "big")).rstrip(b"=").decode("ascii"),
        "y": base64.urlsafe_b64encode(numbers.y.to_bytes(32, "big")).rstrip(b"=").decode("ascii"),
    }

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [jwk]})

    profile = _make_profile()
    app = _build_test_app(handler, FakeProfileSession([profile]))
    now = datetime.now(UTC)
    token = jwt.encode(
        {
            "sub": str(profile.id),
            "email": profile.email,
            "aud": "authenticated",
            "iss": TEST_ISSUER,
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        key=private_key,
        algorithm="ES256",
        headers={"kid": "es256-kid-1"},
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json()["id"] == str(profile.id)


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Basic abc123"},
        {"Authorization": "Bearer not-a-jwt"},
    ],
)
async def test_missing_or_malformed_auth_header_returns_401(
    rsa_keypair: RSAKeyPair,
    headers: dict[str, str],
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    app = _build_test_app(handler, FakeProfileSession())
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers=headers)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_expired_token_returns_401(rsa_keypair: RSAKeyPair) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile()
    app = _build_test_app(handler, FakeProfileSession([profile]))
    token = make_jwt(
        rsa_keypair,
        sub=profile.id,
        expires_delta=timedelta(minutes=-5),
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    ("claim_kwargs",),
    [
        ({"audience": "anon"},),
        ({"issuer": "https://other.supabase.co/auth/v1"},),
    ],
)
async def test_bad_aud_or_iss_returns_401(
    rsa_keypair: RSAKeyPair,
    claim_kwargs: dict[str, Any],
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile()
    app = _build_test_app(handler, FakeProfileSession([profile]))
    token = make_jwt(rsa_keypair, sub=profile.id, **claim_kwargs)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"


async def test_unknown_kid_triggers_single_refresh_for_key_rotation(
    rsa_keypair: RSAKeyPair,
) -> None:
    rotated_keypair = generate_rsa_keypair(kid="test-kid-2")
    fetch_count = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal fetch_count
        fetch_count += 1
        keys = [rsa_keypair.public_jwk] if fetch_count == 1 else [rotated_keypair.public_jwk]
        return httpx.Response(200, json={"keys": keys})

    profile = _make_profile()
    app = _build_test_app(
        handler,
        FakeProfileSession([profile]),
        refresh_cooldown_seconds=0.0,
    )
    token_old = make_jwt(rsa_keypair, sub=profile.id)
    token_new = make_jwt(rotated_keypair, sub=profile.id)
    token_missing = make_jwt(rotated_keypair, sub=profile.id, kid="missing-kid")

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        r1 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_old}"})
        r2 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_new}"})
        r3 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_missing}"})

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 401
    assert fetch_count == 3


async def test_unknown_kid_respects_refresh_cooldown(rsa_keypair: RSAKeyPair) -> None:
    fetch_count = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal fetch_count
        fetch_count += 1
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile()
    app = _build_test_app(
        handler,
        FakeProfileSession([profile]),
        refresh_cooldown_seconds=30.0,
    )
    token_valid = make_jwt(rsa_keypair, sub=profile.id)
    token_fake_kid = make_jwt(rsa_keypair, sub=profile.id, kid="forged-kid")

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        r1 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_valid}"})
        r2 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_fake_kid}"})
        r3 = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token_fake_kid}"})

    assert r1.status_code == 200
    assert r2.status_code == 401
    assert r3.status_code == 401
    assert fetch_count == 1


async def test_unsupported_algorithm_hs256_returns_401(rsa_keypair: RSAKeyPair) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    hs_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "aud": "authenticated",
            "iss": f"{TEST_SUPABASE_URL}/auth/v1",
            "exp": 9999999999,
        },
        key="super-secret-symmetric-key-with-32b",
        algorithm="HS256",
        headers={"kid": rsa_keypair.kid},
    )
    app = _build_test_app(handler, FakeProfileSession())

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {hs_token}"})

    assert response.status_code == 401


async def test_jwks_fetch_failure_returns_503(rsa_keypair: RSAKeyPair) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text="boom")

    app = _build_test_app(handler, FakeProfileSession())
    token = make_jwt(rsa_keypair)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "service_unavailable"


@pytest.mark.parametrize("status_value", ["pending", "disabled"])
async def test_get_me_allowed_but_patch_me_forbidden_for_inactive_users(
    rsa_keypair: RSAKeyPair,
    status_value: str,
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile(status=status_value)
    app = _build_test_app(handler, FakeProfileSession([profile]))
    token = make_jwt(rsa_keypair, sub=profile.id)
    headers = {"Authorization": f"Bearer {token}"}

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        get_resp = await client.get("/api/v1/me", headers=headers)
        patch_resp = await client.patch(
            "/api/v1/me",
            headers=headers,
            json={"display_name": "Updated"},
        )

    assert get_resp.status_code == 200
    assert get_resp.json()["status"] == status_value
    assert patch_resp.status_code == 403
    assert patch_resp.json()["error"]["code"] == "forbidden"


async def test_missing_profile_returns_404_when_dev_auto_provision_disabled(
    rsa_keypair: RSAKeyPair,
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    app = _build_test_app(handler, FakeProfileSession(), dev_auto_provision=False)
    token = make_jwt(rsa_keypair)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


async def test_dev_auto_provision_creates_active_profile(rsa_keypair: RSAKeyPair) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    user_id = uuid.uuid4()
    session = FakeProfileSession()
    app = _build_test_app(handler, session, dev_auto_provision=True)
    token = make_jwt(
        rsa_keypair,
        sub=user_id,
        email="dev@example.com",
        user_metadata={"full_name": "Dev User"},
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 200
    assert response.json() == {
        "id": str(user_id),
        "email": "dev@example.com",
        "display_name": "Dev User",
        "default_payment_note": None,
        "status": "active",
    }
    assert session.commits == 1


async def test_patch_me_partial_update_clear_and_rejects_extra_fields(
    rsa_keypair: RSAKeyPair,
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    profile = _make_profile(display_name="Alice", default_payment_note="GCash 0917")
    session = FakeProfileSession([profile])
    app = _build_test_app(handler, session)
    token = make_jwt(rsa_keypair, sub=profile.id)
    headers = {"Authorization": f"Bearer {token}"}

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        partial = await client.patch(
            "/api/v1/me",
            headers=headers,
            json={"display_name": "  Alice M.  "},
        )
        cleared = await client.patch(
            "/api/v1/me",
            headers=headers,
            json={"default_payment_note": "   "},
        )
        extra = await client.patch(
            "/api/v1/me",
            headers=headers,
            json={"status": "disabled"},
        )

    assert partial.status_code == 200
    assert partial.json()["display_name"] == "Alice M."
    assert partial.json()["default_payment_note"] == "GCash 0917"
    assert cleared.status_code == 200
    assert cleared.json()["default_payment_note"] is None
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "validation_error"
