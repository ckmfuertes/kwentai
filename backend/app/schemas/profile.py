import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ProfileStatus = Literal["pending", "active", "disabled"]


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    display_name: str | None
    default_payment_note: str | None
    status: ProfileStatus


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None = Field(default=None, max_length=120)
    default_payment_note: str | None = Field(default=None, max_length=500)

    @field_validator("display_name", "default_payment_note")
    @classmethod
    def normalize_blank_to_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None
