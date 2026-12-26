import base64
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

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
