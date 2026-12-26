from datetime import date

from pydantic import BaseModel

from app.schemas.split import Currency, SplitResult


class PublicBillResponse(BaseModel):
    title: str
    bill_date: date
    currency: Currency
    payment_note: str | None
    payer_name: str | None
    split: SplitResult
