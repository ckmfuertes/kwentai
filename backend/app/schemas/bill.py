import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator

from app.schemas.split import AdjustmentDistribution, Currency, SplitResult

_INT32_MAX = 2_147_483_647
_INT64_MIN = -(2**63)
_INT64_MAX = 2**63 - 1


def _strip_required(value: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError("Value must not be blank")
    return stripped


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


class BillParticipantWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(min_length=1, max_length=100)
    id: uuid.UUID | None = None
    name: str = Field(min_length=1, max_length=120)

    _normalize_client_id = field_validator("client_id")(_strip_required)
    _normalize_name = field_validator("name")(_strip_required)


class SplitPreviewParticipant(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=120)
    is_paid: bool = False
    paid_at: datetime | None = None
    paid_amount_minor: StrictInt | None = Field(default=None, ge=_INT64_MIN, le=_INT64_MAX)

    _normalize_client_id = field_validator("client_id")(_strip_required)
    _normalize_name = field_validator("name")(_strip_required)


class BillAllocationWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    participant_client_id: str = Field(min_length=1, max_length=100)
    weight: StrictInt = Field(default=1, ge=1, le=_INT32_MAX)

    _normalize_participant_client_id = field_validator("participant_client_id")(_strip_required)


class BillItemWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    quantity: StrictInt = Field(default=1, ge=1, le=_INT32_MAX)
    line_total_minor: StrictInt = Field(ge=0, le=_INT64_MAX)
    allocations: list[BillAllocationWrite] = Field(default_factory=list, max_length=100)

    _normalize_name = field_validator("name")(_strip_required)


class BillAdjustmentWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=120)
    amount_minor: StrictInt = Field(ge=_INT64_MIN, le=_INT64_MAX)
    distribution: AdjustmentDistribution = "proportional"

    _normalize_label = field_validator("label")(_strip_required)


def _validate_client_references(
    participants: list[BillParticipantWrite] | list[SplitPreviewParticipant],
    items: list[BillItemWrite],
    paid_by_client_id: str | None,
) -> None:
    client_ids: set[str] = set()
    for participant in participants:
        if participant.client_id in client_ids:
            raise ValueError(f"Duplicate participant client_id: {participant.client_id}")
        client_ids.add(participant.client_id)

    if paid_by_client_id is not None and paid_by_client_id not in client_ids:
        raise ValueError(f"Unknown paid_by_client_id: {paid_by_client_id}")

    for idx, item in enumerate(items):
        seen: set[str] = set()
        for alloc in item.allocations:
            if alloc.participant_client_id not in client_ids:
                raise ValueError(
                    f"Unknown participant_client_id in item {idx}: {alloc.participant_client_id}"
                )
            if alloc.participant_client_id in seen:
                raise ValueError(
                    f"Duplicate allocation for participant_client_id "
                    f"{alloc.participant_client_id} in item {idx}"
                )
            seen.add(alloc.participant_client_id)


class BillWriteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    bill_date: date
    currency: Currency = "PHP"
    included_tax_minor: StrictInt | None = Field(default=None, ge=_INT64_MIN, le=_INT64_MAX)
    printed_total_minor: StrictInt | None = Field(default=None, ge=_INT64_MIN, le=_INT64_MAX)
    payment_note: str | None = Field(default=None, max_length=500)
    paid_by_client_id: str | None = None
    participants: list[BillParticipantWrite] = Field(default_factory=list, max_length=100)
    items: list[BillItemWrite] = Field(default_factory=list, max_length=500)
    adjustments: list[BillAdjustmentWrite] = Field(default_factory=list, max_length=50)

    _normalize_title = field_validator("title")(_strip_required)
    _normalize_payment_note = field_validator("payment_note")(_strip_optional)
    _normalize_paid_by = field_validator("paid_by_client_id")(_strip_optional)

    @model_validator(mode="after")
    def validate_bill_references(self) -> BillWriteRequest:
        _validate_client_references(self.participants, self.items, self.paid_by_client_id)

        seen_ids: set[uuid.UUID] = set()
        for participant in self.participants:
            if participant.id is not None:
                if participant.id in seen_ids:
                    raise ValueError(f"Duplicate participant id: {participant.id}")
                seen_ids.add(participant.id)

        return self


class SplitPreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    participants: list[SplitPreviewParticipant] = Field(default_factory=list, max_length=100)
    items: list[BillItemWrite] = Field(default_factory=list, max_length=500)
    adjustments: list[BillAdjustmentWrite] = Field(default_factory=list, max_length=50)
    paid_by_client_id: str | None = None
    included_tax_minor: StrictInt | None = Field(default=None, ge=_INT64_MIN, le=_INT64_MAX)
    printed_total_minor: StrictInt | None = Field(default=None, ge=_INT64_MIN, le=_INT64_MAX)

    _normalize_paid_by = field_validator("paid_by_client_id")(_strip_optional)

    @model_validator(mode="after")
    def validate_preview_references(self) -> SplitPreviewRequest:
        _validate_client_references(self.participants, self.items, self.paid_by_client_id)
        return self


class PaymentToggleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_paid: bool


class SharingUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_public: bool | None = None
    rotate_slug: bool = False


class SharingResponse(BaseModel):
    share_slug: str
    is_public: bool


class BillParticipantResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    sort_order: int
    is_paid: bool
    paid_at: datetime | None
    paid_amount_minor: StrictInt | None


class BillAllocationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    participant_id: uuid.UUID
    weight: StrictInt


class BillItemResponse(BaseModel):
    id: uuid.UUID
    name: str
    quantity: StrictInt
    line_total_minor: StrictInt
    sort_order: int
    allocations: list[BillAllocationResponse]


class BillAdjustmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    label: str
    amount_minor: StrictInt
    distribution: AdjustmentDistribution
    sort_order: int


class BillSummaryResponse(BaseModel):
    id: uuid.UUID
    title: str
    bill_date: date
    currency: Currency
    computed_total_minor: StrictInt
    printed_total_minor: StrictInt | None
    reconciliation_delta_minor: StrictInt | None
    unassigned_total_minor: StrictInt
    participant_count: int
    paid_count: int
    unpaid_count: int
    is_public: bool
    share_slug: str
    created_at: datetime
    updated_at: datetime


class BillListResponse(BaseModel):
    items: list[BillSummaryResponse]
    has_more: bool


class BillDetailResponse(BaseModel):
    id: uuid.UUID
    title: str
    bill_date: date
    currency: Currency
    included_tax_minor: StrictInt | None
    printed_total_minor: StrictInt | None
    payment_note: str | None
    paid_by_participant_id: uuid.UUID | None
    share_slug: str
    is_public: bool
    created_at: datetime
    updated_at: datetime
    participants: list[BillParticipantResponse]
    items: list[BillItemResponse]
    adjustments: list[BillAdjustmentResponse]
    split: SplitResult
