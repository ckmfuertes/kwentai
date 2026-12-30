from datetime import date

from pydantic import BaseModel, Field, StrictInt, field_validator, model_validator

from app.schemas.split import AdjustmentDistribution, Currency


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


def _is_iso_date(value: str) -> bool:
    if len(value) != 10 or value[4] != "-" or value[7] != "-":
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


class ExtractedItem(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    quantity: StrictInt = Field(default=1, ge=1)
    line_total_minor: StrictInt = Field(ge=0)

    _normalize_name = field_validator("name")(_strip_required)


class ExtractedAdjustment(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    amount_minor: StrictInt
    distribution: AdjustmentDistribution = "proportional"

    _normalize_label = field_validator("label")(_strip_required)


class ExtractedReceipt(BaseModel):
    is_receipt: bool
    merchant_name: str | None = None
    receipt_date: str | None = None
    currency: Currency = "PHP"
    items: list[ExtractedItem] = Field(default_factory=list)
    adjustments: list[ExtractedAdjustment] = Field(default_factory=list)
    included_tax_minor: StrictInt | None = None
    printed_total_minor: StrictInt | None = None
    warnings: list[str] = Field(default_factory=list)

    _normalize_merchant_name = field_validator("merchant_name")(_strip_optional)
    _normalize_receipt_date = field_validator("receipt_date")(_strip_optional)

    @model_validator(mode="after")
    def validate_receipt_date(self) -> ExtractedReceipt:
        if self.receipt_date is not None and not _is_iso_date(self.receipt_date):
            self.receipt_date = None
            self.warnings.append("Unrecognized receipt date format; please verify.")
        return self


class ReceiptReconciliation(BaseModel):
    items_subtotal_minor: StrictInt
    adjustments_total_minor: StrictInt
    computed_total_minor: StrictInt
    printed_total_minor: StrictInt | None
    reconciliation_delta_minor: StrictInt | None
    included_tax_minor: StrictInt | None


class ReceiptScanResponse(BaseModel):
    receipt: ExtractedReceipt
    reconciliation: ReceiptReconciliation
    model_used: str
