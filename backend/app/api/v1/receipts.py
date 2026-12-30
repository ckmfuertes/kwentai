from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_app_settings, require_active_user
from app.core.config import Settings
from app.core.db import get_db_session
from app.models.profile import Profile
from app.schemas.receipt import ReceiptScanResponse
from app.services.receipt_scanner import (
    MAX_RECEIPT_BYTES,
    ReceiptExtractor,
    build_receipt_extractor,
    scan_receipt,
)

router = APIRouter(prefix="/receipts", tags=["receipts"])


def get_receipt_extractor(
    settings: Annotated[Settings, Depends(get_app_settings)],
) -> ReceiptExtractor:
    return build_receipt_extractor(settings)


@router.post("/scan", response_model=ReceiptScanResponse)
async def scan_receipt_endpoint(
    file: Annotated[UploadFile, File(...)],
    profile: Annotated[Profile, Depends(require_active_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    settings: Annotated[Settings, Depends(get_app_settings)],
    extractor: Annotated[ReceiptExtractor, Depends(get_receipt_extractor)],
) -> ReceiptScanResponse:
    try:
        image_bytes = await file.read(MAX_RECEIPT_BYTES + 1)
    finally:
        await file.close()

    return await scan_receipt(
        session=session,
        user_id=profile.id,
        image_bytes=image_bytes,
        settings=settings,
        extractor=extractor,
    )
