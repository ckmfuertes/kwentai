from fastapi import APIRouter

from app.schemas.demo import DemoBill
from app.services.demo import get_demo_bills

router = APIRouter(prefix="/demo", tags=["demo"])


@router.get("/bills", response_model=list[DemoBill])
async def list_demo_bills() -> list[DemoBill]:
    return get_demo_bills()
