from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_profile, require_active_user
from app.core.db import get_db_session
from app.models.profile import Profile
from app.schemas.profile import ProfileResponse, ProfileUpdateRequest

router = APIRouter(tags=["me"])


@router.get("/me", response_model=ProfileResponse)
async def get_me(
    profile: Annotated[Profile, Depends(get_current_profile)],
) -> Profile:
    return profile


@router.patch("/me", response_model=ProfileResponse)
async def update_me(
    payload: ProfileUpdateRequest,
    profile: Annotated[Profile, Depends(require_active_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Profile:
    updates = payload.model_dump(exclude_unset=True)
    if updates:
        for field, value in updates.items():
            setattr(profile, field, value)
        await session.commit()
        await session.refresh(profile)
    return profile
