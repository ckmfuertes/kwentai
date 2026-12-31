"""add missing FK/quota indexes and pending scan status

Revision ID: 0002_indexes_pending_scan
Revises: 0001_initial_schema
Create Date: 2026-12-31
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002_indexes_pending_scan"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_bill_items_bill_id", "bill_items", ["bill_id"], unique=False)
    op.create_index(
        "ix_bill_adjustments_bill_id",
        "bill_adjustments",
        ["bill_id"],
        unique=False,
    )
    op.create_index(
        "ix_item_allocations_participant_id",
        "item_allocations",
        ["participant_id"],
        unique=False,
    )
    op.create_index(
        "ix_scan_logs_scanned_date_status",
        "scan_logs",
        ["scanned_date", "status"],
        unique=False,
    )
    op.drop_constraint(op.f("ck_scan_logs_status"), "scan_logs", type_="check")
    op.create_check_constraint(
        op.f("ck_scan_logs_status"),
        "scan_logs",
        "status IN ('pending', 'success', 'not_receipt', 'upstream_error')",
    )


def downgrade() -> None:
    op.execute("DELETE FROM scan_logs WHERE status = 'pending'")
    op.drop_constraint(op.f("ck_scan_logs_status"), "scan_logs", type_="check")
    op.create_check_constraint(
        op.f("ck_scan_logs_status"),
        "scan_logs",
        "status IN ('success', 'not_receipt', 'upstream_error')",
    )
    op.drop_index("ix_scan_logs_scanned_date_status", table_name="scan_logs")
    op.drop_index("ix_item_allocations_participant_id", table_name="item_allocations")
    op.drop_index("ix_bill_adjustments_bill_id", table_name="bill_adjustments")
    op.drop_index("ix_bill_items_bill_id", table_name="bill_items")
