"""initial public schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-23
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "profiles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=True),
        sa.Column("default_payment_note", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'pending'"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'active', 'disabled')",
            name=op.f("ck_profiles_status"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_profiles")),
        sa.UniqueConstraint("email", name="uq_profiles_email"),
    )

    op.create_table(
        "bills",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("bill_date", sa.Date(), nullable=False),
        sa.Column("currency", sa.Text(), server_default=sa.text("'PHP'"), nullable=False),
        sa.Column("included_tax_minor", sa.BigInteger(), nullable=True),
        sa.Column("printed_total_minor", sa.BigInteger(), nullable=True),
        sa.Column("payment_note", sa.Text(), nullable=True),
        sa.Column("paid_by_participant_id", sa.Uuid(), nullable=True),
        sa.Column("share_slug", sa.Text(), nullable=False),
        sa.Column("is_public", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "currency IN ('PHP', 'USD', 'CAD', 'SGD', 'EUR')",
            name=op.f("ck_bills_currency"),
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["profiles.id"],
            name=op.f("fk_bills_owner_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bills")),
        sa.UniqueConstraint("share_slug", name="uq_bills_share_slug"),
    )
    op.create_index(
        "ix_bills_owner_id_bill_date",
        "bills",
        ["owner_id", sa.text("bill_date DESC")],
        unique=False,
    )

    op.create_table(
        "bill_participants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("bill_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("is_paid", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("paid_amount_minor", sa.BigInteger(), nullable=True),
        sa.ForeignKeyConstraint(
            ["bill_id"],
            ["bills.id"],
            name=op.f("fk_bill_participants_bill_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bill_participants")),
    )
    # Non-unique so in-place participant reordering never violates mid-statement.
    op.create_index(
        "ix_bill_participants_bill_id_sort_order",
        "bill_participants",
        ["bill_id", "sort_order"],
        unique=False,
    )

    # Deferred to break the circular reference between bills and bill_participants.
    op.create_foreign_key(
        "fk_bills_paid_by_participant_id",
        "bills",
        "bill_participants",
        ["paid_by_participant_id"],
        ["id"],
        ondelete="SET NULL",
    )

    op.create_table(
        "bill_items",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("bill_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("quantity", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("line_total_minor", sa.BigInteger(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.CheckConstraint("quantity >= 1", name=op.f("ck_bill_items_quantity_positive")),
        sa.CheckConstraint(
            "line_total_minor >= 0",
            name=op.f("ck_bill_items_line_total_non_negative"),
        ),
        sa.ForeignKeyConstraint(
            ["bill_id"],
            ["bills.id"],
            name=op.f("fk_bill_items_bill_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bill_items")),
    )

    op.create_table(
        "bill_adjustments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("bill_id", sa.Uuid(), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column(
            "distribution",
            sa.Text(),
            server_default=sa.text("'proportional'"),
            nullable=False,
        ),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "distribution IN ('proportional', 'equal')",
            name=op.f("ck_bill_adjustments_distribution"),
        ),
        sa.ForeignKeyConstraint(
            ["bill_id"],
            ["bills.id"],
            name=op.f("fk_bill_adjustments_bill_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bill_adjustments")),
    )

    op.create_table(
        "item_allocations",
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("participant_id", sa.Uuid(), nullable=False),
        sa.Column("weight", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.CheckConstraint("weight >= 1", name=op.f("ck_item_allocations_weight_positive")),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["bill_items.id"],
            name=op.f("fk_item_allocations_item_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["participant_id"],
            ["bill_participants.id"],
            name=op.f("fk_item_allocations_participant_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "item_id",
            "participant_id",
            name=op.f("pk_item_allocations"),
        ),
    )

    op.create_table(
        "scan_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("scanned_date", sa.Date(), nullable=False),
        sa.Column("model_used", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('success', 'not_receipt', 'upstream_error')",
            name=op.f("ck_scan_logs_status"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["profiles.id"],
            name=op.f("fk_scan_logs_user_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_scan_logs")),
    )
    op.create_index(
        "ix_scan_logs_user_id_scanned_date",
        "scan_logs",
        ["user_id", "scanned_date"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_scan_logs_user_id_scanned_date", table_name="scan_logs")
    op.drop_table("scan_logs")
    op.drop_table("item_allocations")
    op.drop_table("bill_adjustments")
    op.drop_table("bill_items")
    op.drop_constraint("fk_bills_paid_by_participant_id", "bills", type_="foreignkey")
    op.drop_index("ix_bill_participants_bill_id_sort_order", table_name="bill_participants")
    op.drop_table("bill_participants")
    op.drop_index("ix_bills_owner_id_bill_date", table_name="bills")
    op.drop_table("bills")
    op.drop_table("profiles")
