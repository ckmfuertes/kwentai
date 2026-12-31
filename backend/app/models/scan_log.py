import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, utc_now


class ScanLog(Base):
    __tablename__ = "scan_logs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'success', 'not_receipt', 'upstream_error')",
            name="status",
        ),
        Index("ix_scan_logs_user_id_scanned_date", "user_id", "scanned_date"),
        Index("ix_scan_logs_scanned_date_status", "scanned_date", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("profiles.id", ondelete="CASCADE"),
        nullable=False,
    )
    scanned_date: Mapped[date] = mapped_column(Date, nullable=False)
    model_used: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=utc_now,
        server_default=func.now(),
    )
