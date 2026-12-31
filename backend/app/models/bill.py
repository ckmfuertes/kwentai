import secrets
import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
    desc,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Bill(TimestampMixin, Base):
    __tablename__ = "bills"
    __table_args__ = (
        CheckConstraint("currency IN ('PHP', 'USD', 'CAD', 'SGD', 'EUR')", name="currency"),
        UniqueConstraint("share_slug", name="uq_bills_share_slug"),
        Index("ix_bills_owner_id_bill_date", "owner_id", desc("bill_date")),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    bill_date: Mapped[date] = mapped_column(Date, nullable=False)
    currency: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="PHP",
        server_default=text("'PHP'"),
    )
    included_tax_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    printed_total_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    payment_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    paid_by_participant_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey(
            "bill_participants.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_bills_paid_by_participant_id",
        ),
        nullable=True,
    )
    share_slug: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default=lambda: secrets.token_urlsafe(12),
    )
    is_public: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )


class BillParticipant(Base):
    __tablename__ = "bill_participants"
    # Non-unique so in-place participant reordering never violates mid-statement.
    __table_args__ = (Index("ix_bill_participants_bill_id_sort_order", "bill_id", "sort_order"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    bill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("bills.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)
    is_paid: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=text("false"),
    )
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_amount_minor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)


class BillItem(Base):
    __tablename__ = "bill_items"
    __table_args__ = (
        CheckConstraint("quantity >= 1", name="quantity_positive"),
        CheckConstraint("line_total_minor >= 0", name="line_total_non_negative"),
        Index("ix_bill_items_bill_id", "bill_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    bill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("bills.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    quantity: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
    line_total_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)


class BillAdjustment(Base):
    __tablename__ = "bill_adjustments"
    __table_args__ = (
        CheckConstraint("distribution IN ('proportional', 'equal')", name="distribution"),
        Index("ix_bill_adjustments_bill_id", "bill_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    bill_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("bills.id", ondelete="CASCADE"),
        nullable=False,
    )
    label: Mapped[str] = mapped_column(Text, nullable=False)
    amount_minor: Mapped[int] = mapped_column(BigInteger, nullable=False)
    distribution: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        default="proportional",
        server_default=text("'proportional'"),
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)


class ItemAllocation(Base):
    __tablename__ = "item_allocations"
    __table_args__ = (
        CheckConstraint("weight >= 1", name="weight_positive"),
        Index("ix_item_allocations_participant_id", "participant_id"),
    )

    item_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("bill_items.id", ondelete="CASCADE"),
        primary_key=True,
    )
    participant_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("bill_participants.id", ondelete="CASCADE"),
        primary_key=True,
    )
    weight: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1,
        server_default=text("1"),
    )
