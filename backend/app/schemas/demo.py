from datetime import date

from pydantic import BaseModel

from app.schemas.bill import SplitPreviewRequest
from app.schemas.split import Currency, SplitResult


class DemoBill(BaseModel):
    slug: str
    title: str
    description: str
    bill_date: date
    currency: Currency
    payment_note: str | None
    draft: SplitPreviewRequest
    split: SplitResult
