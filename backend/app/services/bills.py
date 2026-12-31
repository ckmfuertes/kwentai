import secrets
import uuid
from collections import defaultdict
from typing import cast

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import utc_now
from app.models.bill import Bill, BillAdjustment, BillItem, BillParticipant, ItemAllocation
from app.schemas.bill import (
    BillAdjustmentResponse,
    BillAllocationResponse,
    BillDetailResponse,
    BillItemResponse,
    BillListResponse,
    BillParticipantResponse,
    BillSummaryResponse,
    BillWriteRequest,
    SharingResponse,
    SharingUpdateRequest,
    SplitPreviewRequest,
)
from app.schemas.share import PublicBillResponse
from app.schemas.split import (
    AdjustmentDistribution,
    Currency,
    SplitAdjustmentInput,
    SplitAllocationInput,
    SplitInput,
    SplitItemInput,
    SplitParticipantInput,
    SplitResult,
)
from app.services.splitter import compute_split


def preview_split(payload: SplitPreviewRequest) -> SplitResult:
    split_input = SplitInput(
        participants=[
            SplitParticipantInput(
                participant_id=p.client_id,
                name=p.name,
                sort_order=idx,
                is_paid=p.is_paid,
                paid_at=p.paid_at,
                paid_amount_minor=p.paid_amount_minor,
            )
            for idx, p in enumerate(payload.participants)
        ],
        items=[
            SplitItemInput(
                item_id=f"i-{idx}",
                name=item.name,
                quantity=item.quantity,
                line_total_minor=item.line_total_minor,
                allocations=[
                    SplitAllocationInput(
                        participant_id=alloc.participant_client_id,
                        weight=alloc.weight,
                    )
                    for alloc in item.allocations
                ],
            )
            for idx, item in enumerate(payload.items)
        ],
        adjustments=[
            SplitAdjustmentInput(
                label=adj.label,
                amount_minor=adj.amount_minor,
                distribution=adj.distribution,
            )
            for adj in payload.adjustments
        ],
        paid_by_participant_id=payload.paid_by_client_id,
        included_tax_minor=payload.included_tax_minor,
        printed_total_minor=payload.printed_total_minor,
    )
    return compute_split(split_input)


def _build_split_input(
    bill: Bill,
    participants: list[BillParticipant],
    items: list[BillItem],
    adjustments: list[BillAdjustment],
    allocations_by_item: dict[uuid.UUID, list[ItemAllocation]],
    *,
    opaque_ids: bool = False,
) -> SplitInput:
    participant_id_map = {
        p.id: (f"p-{idx}" if opaque_ids else str(p.id)) for idx, p in enumerate(participants)
    }
    return SplitInput(
        participants=[
            SplitParticipantInput(
                participant_id=participant_id_map[p.id],
                name=p.name,
                sort_order=p.sort_order,
                is_paid=p.is_paid,
                paid_at=p.paid_at,
                paid_amount_minor=p.paid_amount_minor,
            )
            for p in participants
        ],
        items=[
            SplitItemInput(
                item_id=f"i-{idx}" if opaque_ids else str(item.id),
                name=item.name,
                quantity=item.quantity,
                line_total_minor=item.line_total_minor,
                allocations=[
                    SplitAllocationInput(
                        participant_id=participant_id_map[alloc.participant_id],
                        weight=alloc.weight,
                    )
                    for alloc in allocations_by_item.get(item.id, [])
                ],
            )
            for idx, item in enumerate(items)
        ],
        adjustments=[
            SplitAdjustmentInput(
                label=adj.label,
                amount_minor=adj.amount_minor,
                distribution=cast(AdjustmentDistribution, adj.distribution),
            )
            for adj in adjustments
        ],
        paid_by_participant_id=(
            participant_id_map.get(bill.paid_by_participant_id)
            if bill.paid_by_participant_id is not None
            else None
        ),
        included_tax_minor=bill.included_tax_minor,
        printed_total_minor=bill.printed_total_minor,
    )


async def _load_bill_children(
    session: AsyncSession,
    bill_id: uuid.UUID,
) -> tuple[
    list[BillParticipant],
    list[BillItem],
    list[BillAdjustment],
    dict[uuid.UUID, list[ItemAllocation]],
]:
    participants = list(
        (
            await session.scalars(
                select(BillParticipant)
                .where(BillParticipant.bill_id == bill_id)
                .order_by(BillParticipant.sort_order, BillParticipant.id)
            )
        ).all()
    )
    items = list(
        (
            await session.scalars(
                select(BillItem)
                .where(BillItem.bill_id == bill_id)
                .order_by(BillItem.sort_order, BillItem.id)
            )
        ).all()
    )
    adjustments = list(
        (
            await session.scalars(
                select(BillAdjustment)
                .where(BillAdjustment.bill_id == bill_id)
                .order_by(BillAdjustment.sort_order, BillAdjustment.id)
            )
        ).all()
    )

    allocations_by_item: dict[uuid.UUID, list[ItemAllocation]] = defaultdict(list)
    if items:
        item_ids = [item.id for item in items]
        allocations = (
            await session.scalars(
                select(ItemAllocation).where(ItemAllocation.item_id.in_(item_ids))
            )
        ).all()
        for alloc in allocations:
            allocations_by_item[alloc.item_id].append(alloc)

    return participants, items, adjustments, allocations_by_item


def _to_bill_detail(
    bill: Bill,
    participants: list[BillParticipant],
    items: list[BillItem],
    adjustments: list[BillAdjustment],
    allocations_by_item: dict[uuid.UUID, list[ItemAllocation]],
) -> BillDetailResponse:
    split = compute_split(
        _build_split_input(bill, participants, items, adjustments, allocations_by_item)
    )
    participant_order = {p.id: idx for idx, p in enumerate(participants)}

    return BillDetailResponse(
        id=bill.id,
        title=bill.title,
        bill_date=bill.bill_date,
        currency=cast(Currency, bill.currency),
        included_tax_minor=bill.included_tax_minor,
        printed_total_minor=bill.printed_total_minor,
        payment_note=bill.payment_note,
        paid_by_participant_id=bill.paid_by_participant_id,
        share_slug=bill.share_slug,
        is_public=bill.is_public,
        created_at=bill.created_at,
        updated_at=bill.updated_at,
        participants=[BillParticipantResponse.model_validate(p) for p in participants],
        items=[
            BillItemResponse(
                id=item.id,
                name=item.name,
                quantity=item.quantity,
                line_total_minor=item.line_total_minor,
                sort_order=item.sort_order,
                allocations=[
                    BillAllocationResponse.model_validate(alloc)
                    for alloc in sorted(
                        allocations_by_item.get(item.id, []),
                        key=lambda a: participant_order.get(a.participant_id, 0),
                    )
                ],
            )
            for item in items
        ],
        adjustments=[BillAdjustmentResponse.model_validate(adj) for adj in adjustments],
        split=split,
    )


async def list_bills(
    session: AsyncSession,
    owner_id: uuid.UUID,
    *,
    limit: int = 20,
    offset: int = 0,
) -> BillListResponse:
    rows = list(
        (
            await session.scalars(
                select(Bill)
                .where(Bill.owner_id == owner_id)
                .order_by(Bill.bill_date.desc(), Bill.created_at.desc(), Bill.id.desc())
                .offset(offset)
                .limit(limit + 1)
            )
        ).all()
    )
    has_more = len(rows) > limit
    bills = rows[:limit]
    if not bills:
        return BillListResponse(items=[], has_more=False)

    bill_ids = [b.id for b in bills]
    participants_by_bill: dict[uuid.UUID, list[BillParticipant]] = defaultdict(list)
    for p in (
        await session.scalars(
            select(BillParticipant)
            .where(BillParticipant.bill_id.in_(bill_ids))
            .order_by(BillParticipant.sort_order, BillParticipant.id)
        )
    ).all():
        participants_by_bill[p.bill_id].append(p)

    items_by_bill: dict[uuid.UUID, list[BillItem]] = defaultdict(list)
    item_ids: list[uuid.UUID] = []
    for item in (
        await session.scalars(
            select(BillItem)
            .where(BillItem.bill_id.in_(bill_ids))
            .order_by(BillItem.sort_order, BillItem.id)
        )
    ).all():
        items_by_bill[item.bill_id].append(item)
        item_ids.append(item.id)

    adjustments_by_bill: dict[uuid.UUID, list[BillAdjustment]] = defaultdict(list)
    for adj in (
        await session.scalars(
            select(BillAdjustment)
            .where(BillAdjustment.bill_id.in_(bill_ids))
            .order_by(BillAdjustment.sort_order, BillAdjustment.id)
        )
    ).all():
        adjustments_by_bill[adj.bill_id].append(adj)

    allocations_by_item: dict[uuid.UUID, list[ItemAllocation]] = defaultdict(list)
    if item_ids:
        for alloc in (
            await session.scalars(
                select(ItemAllocation).where(ItemAllocation.item_id.in_(item_ids))
            )
        ).all():
            allocations_by_item[alloc.item_id].append(alloc)

    summaries: list[BillSummaryResponse] = []
    for bill in bills:
        participants = participants_by_bill.get(bill.id, [])
        split = compute_split(
            _build_split_input(
                bill,
                participants,
                items_by_bill.get(bill.id, []),
                adjustments_by_bill.get(bill.id, []),
                allocations_by_item,
            )
        )
        non_payers = [p for p in split.participants if not p.is_payer]
        paid_count = sum(1 for p in non_payers if p.is_paid)
        summaries.append(
            BillSummaryResponse(
                id=bill.id,
                title=bill.title,
                bill_date=bill.bill_date,
                currency=cast(Currency, bill.currency),
                computed_total_minor=split.computed_total_minor,
                printed_total_minor=split.printed_total_minor,
                reconciliation_delta_minor=split.reconciliation_delta_minor,
                unassigned_total_minor=split.unassigned.total_minor,
                participant_count=len(participants),
                paid_count=paid_count,
                unpaid_count=len(non_payers) - paid_count,
                is_public=bill.is_public,
                share_slug=bill.share_slug,
                created_at=bill.created_at,
                updated_at=bill.updated_at,
            )
        )
    return BillListResponse(items=summaries, has_more=has_more)


async def get_bill_detail(session: AsyncSession, bill: Bill) -> BillDetailResponse:
    participants, items, adjustments, allocations_by_item = await _load_bill_children(
        session, bill.id
    )
    return _to_bill_detail(bill, participants, items, adjustments, allocations_by_item)


async def _write_items_and_adjustments(
    session: AsyncSession,
    bill_id: uuid.UUID,
    payload: BillWriteRequest,
    client_id_to_participant: dict[str, BillParticipant],
) -> tuple[list[BillItem], list[BillAdjustment], dict[uuid.UUID, list[ItemAllocation]]]:
    items: list[BillItem] = []
    for idx, item_in in enumerate(payload.items):
        item = BillItem(
            bill_id=bill_id,
            name=item_in.name,
            quantity=item_in.quantity,
            line_total_minor=item_in.line_total_minor,
            sort_order=idx,
        )
        session.add(item)
        items.append(item)
    await session.flush()

    allocations_by_item: dict[uuid.UUID, list[ItemAllocation]] = defaultdict(list)
    for item, item_in in zip(items, payload.items, strict=True):
        for alloc_in in item_in.allocations:
            alloc = ItemAllocation(
                item_id=item.id,
                participant_id=client_id_to_participant[alloc_in.participant_client_id].id,
                weight=alloc_in.weight,
            )
            session.add(alloc)
            allocations_by_item[item.id].append(alloc)

    adjustments: list[BillAdjustment] = []
    for idx, adj_in in enumerate(payload.adjustments):
        adj = BillAdjustment(
            bill_id=bill_id,
            label=adj_in.label,
            amount_minor=adj_in.amount_minor,
            distribution=adj_in.distribution,
            sort_order=idx,
        )
        session.add(adj)
        adjustments.append(adj)

    return items, adjustments, allocations_by_item


async def create_bill(
    session: AsyncSession,
    owner_id: uuid.UUID,
    payload: BillWriteRequest,
) -> BillDetailResponse:
    bill = Bill(
        owner_id=owner_id,
        title=payload.title,
        bill_date=payload.bill_date,
        currency=payload.currency,
        included_tax_minor=payload.included_tax_minor,
        printed_total_minor=payload.printed_total_minor,
        payment_note=payload.payment_note,
        paid_by_participant_id=None,
    )
    session.add(bill)
    await session.flush()

    participants: list[BillParticipant] = []
    client_id_to_participant: dict[str, BillParticipant] = {}
    for idx, p_in in enumerate(payload.participants):
        participant = BillParticipant(
            bill_id=bill.id,
            name=p_in.name,
            sort_order=idx,
        )
        session.add(participant)
        participants.append(participant)
        client_id_to_participant[p_in.client_id] = participant
    await session.flush()

    if payload.paid_by_client_id is not None:
        bill.paid_by_participant_id = client_id_to_participant[payload.paid_by_client_id].id

    items, adjustments, allocations_by_item = await _write_items_and_adjustments(
        session, bill.id, payload, client_id_to_participant
    )
    await session.commit()
    return _to_bill_detail(bill, participants, items, adjustments, allocations_by_item)


async def _lock_bill(session: AsyncSession, bill_id: uuid.UUID) -> Bill:
    bill = await session.scalar(
        select(Bill)
        .where(Bill.id == bill_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if bill is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bill not found",
        )
    return bill


async def update_bill(
    session: AsyncSession,
    bill: Bill,
    payload: BillWriteRequest,
) -> BillDetailResponse:
    bill = await _lock_bill(session, bill.id)
    existing_participants, existing_items, existing_adjustments, _ = await _load_bill_children(
        session, bill.id
    )
    existing_by_id = {p.id: p for p in existing_participants}

    for p_in in payload.participants:
        if p_in.id is not None and p_in.id not in existing_by_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Participant id {p_in.id} does not belong to this bill",
            )

    retained_ids = {p_in.id for p_in in payload.participants if p_in.id is not None}

    # Clear payer FK and old children first so deletes cannot violate references mid-transaction.
    bill.paid_by_participant_id = None
    await session.flush()

    for old_item in existing_items:
        await session.delete(old_item)
    for old_adj in existing_adjustments:
        await session.delete(old_adj)
    for old_participant in existing_participants:
        if old_participant.id not in retained_ids:
            await session.delete(old_participant)
    await session.flush()

    participants: list[BillParticipant] = []
    client_id_to_participant: dict[str, BillParticipant] = {}
    for idx, p_in in enumerate(payload.participants):
        if p_in.id is not None:
            participant = existing_by_id[p_in.id]
            participant.name = p_in.name
            participant.sort_order = idx
        else:
            participant = BillParticipant(
                bill_id=bill.id,
                name=p_in.name,
                sort_order=idx,
            )
            session.add(participant)
        participants.append(participant)
        client_id_to_participant[p_in.client_id] = participant
    await session.flush()

    bill.title = payload.title
    bill.bill_date = payload.bill_date
    bill.currency = payload.currency
    bill.included_tax_minor = payload.included_tax_minor
    bill.printed_total_minor = payload.printed_total_minor
    bill.payment_note = payload.payment_note
    bill.updated_at = utc_now()

    if payload.paid_by_client_id is not None:
        new_payer = client_id_to_participant[payload.paid_by_client_id]
        bill.paid_by_participant_id = new_payer.id
        if new_payer.is_paid:
            new_payer.is_paid = False
            new_payer.paid_at = None
            new_payer.paid_amount_minor = None

    items, adjustments, allocations_by_item = await _write_items_and_adjustments(
        session, bill.id, payload, client_id_to_participant
    )
    await session.commit()
    return _to_bill_detail(bill, participants, items, adjustments, allocations_by_item)


async def delete_bill(session: AsyncSession, bill: Bill) -> None:
    await session.delete(bill)
    await session.commit()


async def toggle_participant_payment(
    session: AsyncSession,
    bill: Bill,
    participant_id: uuid.UUID,
    is_paid: bool,
) -> BillDetailResponse:
    bill = await _lock_bill(session, bill.id)
    participants, items, adjustments, allocations_by_item = await _load_bill_children(
        session, bill.id
    )
    participant = next((p for p in participants if p.id == participant_id), None)
    if participant is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Participant not found",
        )
    if bill.paid_by_participant_id == participant.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot toggle payment status for the payer",
        )

    if is_paid:
        split = compute_split(
            _build_split_input(bill, participants, items, adjustments, allocations_by_item)
        )
        current = next(p for p in split.participants if p.participant_id == str(participant.id))
        participant.is_paid = True
        participant.paid_at = utc_now()
        participant.paid_amount_minor = current.total_minor
    else:
        participant.is_paid = False
        participant.paid_at = None
        participant.paid_amount_minor = None

    bill.updated_at = utc_now()
    await session.commit()
    return _to_bill_detail(bill, participants, items, adjustments, allocations_by_item)


async def update_bill_sharing(
    session: AsyncSession,
    bill: Bill,
    payload: SharingUpdateRequest,
) -> SharingResponse:
    changed = False
    if payload.is_public is not None:
        bill.is_public = payload.is_public
        changed = True
    if payload.rotate_slug:
        bill.share_slug = secrets.token_urlsafe(12)
        changed = True
    if changed:
        bill.updated_at = utc_now()
        await session.commit()
        await session.refresh(bill)
    return SharingResponse(share_slug=bill.share_slug, is_public=bill.is_public)


async def get_public_bill(session: AsyncSession, slug: str) -> PublicBillResponse:
    bill = await session.scalar(
        select(Bill).where(Bill.share_slug == slug, Bill.is_public.is_(True))
    )
    if bill is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared bill not found",
        )

    participants, items, adjustments, allocations_by_item = await _load_bill_children(
        session, bill.id
    )
    split = compute_split(
        _build_split_input(
            bill,
            participants,
            items,
            adjustments,
            allocations_by_item,
            opaque_ids=True,
        )
    )
    payer_name = next(
        (p.name for p in participants if p.id == bill.paid_by_participant_id),
        None,
    )
    return PublicBillResponse(
        title=bill.title,
        bill_date=bill.bill_date,
        currency=cast(Currency, bill.currency),
        payment_note=bill.payment_note,
        payer_name=payer_name,
        split=split,
    )
