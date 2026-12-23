from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, StrictInt, model_validator

Currency = Literal["PHP", "USD", "CAD", "SGD", "EUR"]
AdjustmentDistribution = Literal["proportional", "equal"]


class SplitParticipantInput(BaseModel):
    participant_id: str
    name: str
    sort_order: int = 0
    is_paid: bool = False
    paid_at: datetime | None = None
    paid_amount_minor: StrictInt | None = None


class SplitAllocationInput(BaseModel):
    participant_id: str
    weight: StrictInt = Field(default=1, ge=1)


class SplitItemInput(BaseModel):
    item_id: str
    name: str
    quantity: StrictInt = Field(default=1, ge=1)
    line_total_minor: StrictInt = Field(ge=0)
    allocations: list[SplitAllocationInput] = Field(default_factory=list)


class SplitAdjustmentInput(BaseModel):
    label: str
    amount_minor: StrictInt
    distribution: AdjustmentDistribution = "proportional"


class SplitInput(BaseModel):
    participants: list[SplitParticipantInput] = Field(default_factory=list)
    items: list[SplitItemInput] = Field(default_factory=list)
    adjustments: list[SplitAdjustmentInput] = Field(default_factory=list)
    paid_by_participant_id: str | None = None
    included_tax_minor: StrictInt | None = None
    printed_total_minor: StrictInt | None = None

    @model_validator(mode="after")
    def validate_references(self) -> SplitInput:
        participant_ids: set[str] = set()
        for participant in self.participants:
            if participant.participant_id in participant_ids:
                raise ValueError(f"Duplicate participant_id: {participant.participant_id}")
            participant_ids.add(participant.participant_id)

        if (
            self.paid_by_participant_id is not None
            and self.paid_by_participant_id not in participant_ids
        ):
            raise ValueError(f"Unknown paid_by_participant_id: {self.paid_by_participant_id}")

        for item in self.items:
            seen: set[str] = set()
            for alloc in item.allocations:
                if alloc.participant_id not in participant_ids:
                    raise ValueError(
                        f"Unknown participant_id in item {item.item_id}: {alloc.participant_id}"
                    )
                if alloc.participant_id in seen:
                    raise ValueError(
                        f"Duplicate allocation for participant_id {alloc.participant_id} "
                        f"in item {item.item_id}"
                    )
                seen.add(alloc.participant_id)

        return self


class ParticipantItemShare(BaseModel):
    item_id: str
    name: str
    weight: StrictInt
    share_minor: StrictInt


class ParticipantSplit(BaseModel):
    participant_id: str
    name: str
    sort_order: int
    is_payer: bool
    item_subtotal_minor: StrictInt
    adjustments_minor: StrictInt
    total_minor: StrictInt
    owes_minor: StrictInt
    is_paid: bool
    paid_at: datetime | None
    paid_amount_minor: StrictInt | None
    paid_drift_minor: StrictInt | None
    items: list[ParticipantItemShare]


class UnassignedItem(BaseModel):
    item_id: str
    name: str
    line_total_minor: StrictInt


class UnassignedSplit(BaseModel):
    item_subtotal_minor: StrictInt
    adjustments_minor: StrictInt
    total_minor: StrictInt
    items: list[UnassignedItem]


class SplitResult(BaseModel):
    items_subtotal_minor: StrictInt
    adjustments_total_minor: StrictInt
    computed_total_minor: StrictInt
    printed_total_minor: StrictInt | None
    reconciliation_delta_minor: StrictInt | None
    included_tax_minor: StrictInt | None
    participants: list[ParticipantSplit]
    unassigned: UnassignedSplit
