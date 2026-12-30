import asyncio
import time
import uuid
from dataclasses import dataclass
from typing import Any

import httpx
import jwt

SUPABASE_AUDIENCE = "authenticated"
ALLOWED_ALGORITHMS = ("RS256", "ES256")
DEFAULT_JWKS_TTL_SECONDS = 300.0
DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS = 30.0
DEFAULT_JWKS_TIMEOUT_SECONDS = 10.0


class InvalidTokenError(Exception):
    """Raised when a bearer JWT fails local cryptographic or claim verification."""


class JWKSFetchError(Exception):
    """Raised when Supabase JWKS cannot be configured or fetched."""


@dataclass(frozen=True)
class AuthUser:
    id: uuid.UUID
    email: str | None = None
    display_name: str | None = None


class JWKSCache:
    def __init__(
        self,
        ttl_seconds: float = DEFAULT_JWKS_TTL_SECONDS,
        refresh_cooldown_seconds: float = DEFAULT_JWKS_REFRESH_COOLDOWN_SECONDS,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._ttl_seconds = ttl_seconds
        self._refresh_cooldown_seconds = refresh_cooldown_seconds
        self._transport = transport
        self._lock = asyncio.Lock()
        self._jwks_url: str | None = None
        self._keys: dict[str, dict[str, Any]] = {}
        self._fetched_at: float = 0.0

    def _is_fresh(self, jwks_url: str) -> bool:
        return (
            self._jwks_url == jwks_url
            and bool(self._keys)
            and (time.monotonic() - self._fetched_at) < self._ttl_seconds
        )

    async def _refresh(self, jwks_url: str) -> None:
        try:
            async with httpx.AsyncClient(
                timeout=DEFAULT_JWKS_TIMEOUT_SECONDS,
                transport=self._transport,
            ) as client:
                response = await client.get(jwks_url)
                response.raise_for_status()
                payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise JWKSFetchError("Failed to fetch JWKS from auth provider") from exc

        raw_keys = payload.get("keys") if isinstance(payload, dict) else None
        if not isinstance(raw_keys, list):
            raise JWKSFetchError("Malformed JWKS payload from auth provider")

        keys: dict[str, dict[str, Any]] = {}
        for item in raw_keys:
            if isinstance(item, dict) and isinstance(item.get("kid"), str) and item["kid"]:
                keys[item["kid"]] = item

        self._jwks_url = jwks_url
        self._keys = keys
        self._fetched_at = time.monotonic()

    async def get_jwk(self, jwks_url: str, kid: str) -> dict[str, Any]:
        if self._is_fresh(jwks_url) and kid in self._keys:
            return self._keys[kid]

        async with self._lock:
            if self._is_fresh(jwks_url) and kid in self._keys:
                return self._keys[kid]
            # Avoid outbound JWKS storms triggered by forged unknown kid headers.
            if (
                self._jwks_url == jwks_url
                and bool(self._keys)
                and (time.monotonic() - self._fetched_at) < self._refresh_cooldown_seconds
            ):
                raise InvalidTokenError("Unknown signing key")
            await self._refresh(jwks_url)
            jwk = self._keys.get(kid)
            if jwk is None:
                raise InvalidTokenError("Unknown signing key")
            return jwk


def _extract_display_name(claims: dict[str, Any]) -> str | None:
    metadata = claims.get("user_metadata")
    if not isinstance(metadata, dict):
        return None
    for key in ("display_name", "full_name", "name"):
        value = metadata.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


async def verify_supabase_jwt(
    token: str,
    *,
    supabase_url: str,
    jwks_cache: JWKSCache,
) -> AuthUser:
    base_url = supabase_url.strip().rstrip("/")
    if not base_url:
        raise JWKSFetchError("SUPABASE_URL is not configured")

    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Malformed token header") from exc

    alg = header.get("alg")
    if alg not in ALLOWED_ALGORITHMS:
        raise InvalidTokenError("Unsupported token algorithm")

    kid = header.get("kid")
    if not isinstance(kid, str) or not kid:
        raise InvalidTokenError("Token header missing kid")

    issuer = f"{base_url}/auth/v1"
    jwks_url = f"{issuer}/.well-known/jwks.json"
    jwk = await jwks_cache.get_jwk(jwks_url, kid)

    jwk_alg = jwk.get("alg")
    if jwk_alg is not None and jwk_alg != alg:
        raise InvalidTokenError("Token algorithm does not match signing key")

    try:
        signing_key = jwt.PyJWK.from_dict(jwk).key
        claims = jwt.decode(
            token,
            key=signing_key,
            algorithms=[alg],
            audience=SUPABASE_AUDIENCE,
            issuer=issuer,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise InvalidTokenError("Token has expired") from exc
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Invalid authentication token") from exc

    sub = claims.get("sub")
    if not isinstance(sub, str):
        raise InvalidTokenError("Token missing subject claim")
    try:
        user_id = uuid.UUID(sub)
    except ValueError as exc:
        raise InvalidTokenError("Invalid token subject") from exc

    raw_email = claims.get("email")
    email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None

    return AuthUser(
        id=user_id,
        email=email,
        display_name=_extract_display_name(claims),
    )
