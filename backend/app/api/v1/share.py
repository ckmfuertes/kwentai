from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db_session
from app.schemas.share import PublicBillResponse
from app.services import bills as bill_service

router = APIRouter(prefix="/share", tags=["share"])


@router.get("/{slug}", response_model=PublicBillResponse)
async def get_shared_bill(
    slug: str,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> PublicBillResponse:
    return await bill_service.get_public_bill(session, slug)
