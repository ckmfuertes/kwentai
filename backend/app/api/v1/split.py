from fastapi import APIRouter

from app.schemas.bill import SplitPreviewRequest
from app.schemas.split import SplitResult
from app.services import bills as bill_service

router = APIRouter(prefix="/split", tags=["split"])


@router.post("/preview", response_model=SplitResult)
async def preview_split(payload: SplitPreviewRequest) -> SplitResult:
    return bill_service.preview_split(payload)
