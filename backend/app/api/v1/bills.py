import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_owned_bill, require_active_user
from app.core.db import get_db_session
from app.models.bill import Bill
from app.models.profile import Profile
from app.schemas.bill import (
    BillDetailResponse,
    BillListResponse,
    BillWriteRequest,
    PaymentToggleRequest,
    SharingResponse,
    SharingUpdateRequest,
)
from app.services import bills as bill_service

router = APIRouter(prefix="/bills", tags=["bills"])


@router.get("", response_model=BillListResponse)
async def list_bills(
    profile: Annotated[Profile, Depends(require_active_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> BillListResponse:
    return await bill_service.list_bills(session, profile.id, limit=limit, offset=offset)


@router.post("", response_model=BillDetailResponse, status_code=status.HTTP_201_CREATED)
async def create_bill(
    payload: BillWriteRequest,
    profile: Annotated[Profile, Depends(require_active_user)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillDetailResponse:
    return await bill_service.create_bill(session, profile.id, payload)


@router.get("/{bill_id}", response_model=BillDetailResponse)
async def get_bill(
    bill: Annotated[Bill, Depends(get_owned_bill)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillDetailResponse:
    return await bill_service.get_bill_detail(session, bill)


@router.put("/{bill_id}", response_model=BillDetailResponse)
async def update_bill(
    payload: BillWriteRequest,
    bill: Annotated[Bill, Depends(get_owned_bill)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillDetailResponse:
    return await bill_service.update_bill(session, bill, payload)


@router.delete("/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bill(
    bill: Annotated[Bill, Depends(get_owned_bill)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> Response:
    await bill_service.delete_bill(session, bill)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{bill_id}/participants/{participant_id}/payment", response_model=BillDetailResponse)
async def toggle_participant_payment(
    participant_id: uuid.UUID,
    payload: PaymentToggleRequest,
    bill: Annotated[Bill, Depends(get_owned_bill)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BillDetailResponse:
    return await bill_service.toggle_participant_payment(
        session, bill, participant_id, payload.is_paid
    )


@router.patch("/{bill_id}/sharing", response_model=SharingResponse)
async def update_bill_sharing(
    payload: SharingUpdateRequest,
    bill: Annotated[Bill, Depends(get_owned_bill)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> SharingResponse:
    return await bill_service.update_bill_sharing(session, bill, payload)
