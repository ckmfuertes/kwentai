import base64
import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import Settings, get_settings
from app.core.db import get_db_session
from app.core.security import JWKSCache
from app.main import create_app
from app.models.profile import Profile

TEST_SUPABASE_URL = "https://example.supabase.co"
TEST_ISSUER = f"{TEST_SUPABASE_URL}/auth/v1"
TEST_JWKS_URL = f"{TEST_ISSUER}/.well-known/jwks.json"


def _b64url_uint(value: int) -> str:
    length = max(1, (value.bit_length() + 7) // 8)
    raw = value.to_bytes(length, byteorder="big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


@dataclass(frozen=True)
class RSAKeyPair:
    kid: str
    private_key: rsa.RSAPrivateKey

    @property
    def public_jwk(self) -> dict[str, Any]:
        numbers = self.private_key.public_key().public_numbers()
        return {
            "kty": "RSA",
            "use": "sig",
            "alg": "RS256",
            "kid": self.kid,
            "n": _b64url_uint(numbers.n),
            "e": _b64url_uint(numbers.e),
        }


def generate_rsa_keypair(kid: str = "test-kid-1") -> RSAKeyPair:
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return RSAKeyPair(kid=kid, private_key=private_key)


def make_jwt(
    keypair: RSAKeyPair,
    *,
    sub: uuid.UUID | None = None,
    email: str | None = "alice@example.com",
    audience: str = "authenticated",
    issuer: str = TEST_ISSUER,
    expires_delta: timedelta = timedelta(minutes=15),
    user_metadata: dict[str, Any] | None = None,
    kid: str | None = None,
) -> str:
    now = datetime.now(UTC)
    claims: dict[str, Any] = {
        "sub": str(sub if sub is not None else uuid.uuid4()),
        "aud": audience,
        "iss": issuer,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    if email is not None:
        claims["email"] = email
    if user_metadata is not None:
        claims["user_metadata"] = user_metadata

    return jwt.encode(
        claims,
        key=keypair.private_key,
        algorithm="RS256",
        headers={"kid": kid if kid is not None else keypair.kid},
    )


@pytest.fixture
def rsa_keypair() -> RSAKeyPair:
    return generate_rsa_keypair(kid="test-kid-1")


@dataclass
class DbTestContext:
    app: FastAPI
    session_factory: async_sessionmaker[AsyncSession]
    rsa_keypair: RSAKeyPair

    def auth_headers(self, user: Profile) -> dict[str, str]:
        token = make_jwt(self.rsa_keypair, sub=user.id, email=user.email)
        return {"Authorization": f"Bearer {token}"}

    async def create_profile(
        self,
        *,
        email_prefix: str = "user",
        display_name: str = "Test User",
        status: str = "active",
    ) -> Profile:
        user = Profile(
            id=uuid.uuid4(),
            email=f"{email_prefix}-{uuid.uuid4().hex[:10]}@example.com",
            display_name=display_name,
            status=status,
        )
        async with self.session_factory() as session:
            session.add(user)
            await session.commit()
        return user


@pytest.fixture
async def db_ctx(rsa_keypair: RSAKeyPair) -> AsyncIterator[DbTestContext]:
    # NullPool keeps each test self-contained across per-function asyncio loops.
    engine = create_async_engine(get_settings().DATABASE_URL, poolclass=NullPool)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    def jwks_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"keys": [rsa_keypair.public_jwk]})

    app = create_app(
        Settings(
            ENVIRONMENT="test",
            SUPABASE_URL=TEST_SUPABASE_URL,
            DEV_AUTO_PROVISION_ACTIVE_PROFILE=False,
        )
    )
    app.state.jwks_cache = JWKSCache(transport=httpx.MockTransport(jwks_handler))

    async def override_db_session() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db_session] = override_db_session

    created_ids: list[uuid.UUID] = []
    ctx = DbTestContext(app=app, session_factory=session_factory, rsa_keypair=rsa_keypair)
    original_create = ctx.create_profile

    async def tracked_create_profile(
        *,
        email_prefix: str = "user",
        display_name: str = "Test User",
        status: str = "active",
    ) -> Profile:
        user = await original_create(
            email_prefix=email_prefix,
            display_name=display_name,
            status=status,
        )
        created_ids.append(user.id)
        return user

    ctx.create_profile = tracked_create_profile  # type: ignore[method-assign]
    try:
        yield ctx
    finally:
        if created_ids:
            async with session_factory() as session:
                await session.execute(delete(Profile).where(Profile.id.in_(created_ids)))
                await session.commit()
        await engine.dispose()
