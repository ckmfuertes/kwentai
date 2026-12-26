import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.db import get_db_session
from app.core.security import (
    AuthUser,
    InvalidTokenError,
    JWKSCache,
    JWKSFetchError,
    verify_supabase_jwt,
)
from app.models.bill import Bill
from app.models.profile import Profile

bearer_scheme = HTTPBearer(auto_error=False)


def get_app_settings(request: Request) -> Settings:
    settings = getattr(request.app.state, "settings", None)
    return settings if isinstance(settings, Settings) else get_settings()


def get_jwks_cache(request: Request) -> JWKSCache:
    return request.app.state.jwks_cache


async def get_current_auth_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    jwks_cache: Annotated[JWKSCache, Depends(get_jwks_cache)],
) -> AuthUser:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid authorization header",
        )

    try:
        return await verify_supabase_jwt(
            credentials.credentials,
            supabase_url=settings.SUPABASE_URL,
            jwks_cache=jwks_cache,
        )
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc
    except JWKSFetchError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


async def get_current_profile(
    auth_user: Annotated[AuthUser, Depends(get_current_auth_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> Profile:
    profile = await session.get(Profile, auth_user.id)
    if profile is not None:
        return profile

    if settings.DEV_AUTO_PROVISION_ACTIVE_PROFILE and settings.ENVIRONMENT != "production":
        if auth_user.email is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token missing email claim",
            )
        # On-conflict ignore avoids a race when concurrent first requests arrive for the same user.
        stmt = (
            pg_insert(Profile)
            .values(
                id=auth_user.id,
                email=auth_user.email,
                display_name=auth_user.display_name,
                status="active",
            )
            .on_conflict_do_nothing()
        )
        await session.execute(stmt)
        await session.commit()
        profile = await session.get(Profile, auth_user.id)
        if profile is not None:
            return profile
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Could not provision profile due to a conflicting record",
        )

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Profile not found",
    )


async def require_active_user(
    profile: Annotated[Profile, Depends(get_current_profile)],
) -> Profile:
    if profile.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {profile.status}",
        )
    return profile


async def get_owned_bill(
    bill_id: uuid.UUID,
    profile: Annotated[Profile, Depends(require_active_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Bill:
    bill = await session.scalar(select(Bill).where(Bill.id == bill_id, Bill.owner_id == profile.id))
    if bill is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bill not found",
        )
    return bill
