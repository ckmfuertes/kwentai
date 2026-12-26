from datetime import date

from app.schemas.bill import (
    BillAdjustmentWrite,
    BillAllocationWrite,
    BillItemWrite,
    SplitPreviewParticipant,
    SplitPreviewRequest,
)
from app.schemas.demo import DemoBill
from app.services.bills import preview_split


def get_demo_bills() -> list[DemoBill]:
    ph_dinner = SplitPreviewRequest(
        participants=[
            SplitPreviewParticipant(client_id="ana", name="Ana"),
            SplitPreviewParticipant(client_id="ben", name="Ben"),
            SplitPreviewParticipant(client_id="carla", name="Carla"),
        ],
        items=[
            BillItemWrite(
                name="House Crispy Sisig",
                quantity=1,
                line_total_minor=34500,
                allocations=[
                    BillAllocationWrite(participant_client_id="ana", weight=1),
                    BillAllocationWrite(participant_client_id="ben", weight=1),
                    BillAllocationWrite(participant_client_id="carla", weight=1),
                ],
            ),
            BillItemWrite(
                name="Garlic Butter Shrimp",
                quantity=1,
                line_total_minor=49500,
                allocations=[
                    BillAllocationWrite(participant_client_id="ana", weight=1),
                    BillAllocationWrite(participant_client_id="ben", weight=1),
                    BillAllocationWrite(participant_client_id="carla", weight=1),
                ],
            ),
            BillItemWrite(
                name="Sinigang na Baboy",
                quantity=1,
                line_total_minor=46000,
                allocations=[
                    BillAllocationWrite(participant_client_id="ana", weight=1),
                    BillAllocationWrite(participant_client_id="carla", weight=1),
                ],
            ),
            BillItemWrite(
                name="Iced Calamansi",
                quantity=3,
                line_total_minor=29700,
                allocations=[
                    BillAllocationWrite(participant_client_id="ana", weight=1),
                    BillAllocationWrite(participant_client_id="ben", weight=1),
                    BillAllocationWrite(participant_client_id="carla", weight=1),
                ],
            ),
        ],
        adjustments=[
            BillAdjustmentWrite(
                label="Service Charge (10%)",
                amount_minor=15970,
                distribution="proportional",
            ),
        ],
        paid_by_client_id="ana",
        included_tax_minor=17111,
        printed_total_minor=175670,
    )

    coffee_run = SplitPreviewRequest(
        participants=[
            SplitPreviewParticipant(client_id="marco", name="Marco"),
            SplitPreviewParticipant(client_id="liza", name="Liza"),
            SplitPreviewParticipant(client_id="ken", name="Ken"),
            SplitPreviewParticipant(client_id="sam", name="Sam"),
        ],
        items=[
            BillItemWrite(
                name="Iced Spanish Latte",
                quantity=3,
                line_total_minor=54000,
                allocations=[
                    BillAllocationWrite(participant_client_id="marco", weight=2),
                    BillAllocationWrite(participant_client_id="liza", weight=1),
                ],
            ),
            BillItemWrite(
                name="Matcha Cream Frappe",
                quantity=1,
                line_total_minor=21500,
                allocations=[
                    BillAllocationWrite(participant_client_id="ken", weight=1),
                ],
            ),
            BillItemWrite(
                name="Butter Croissant",
                quantity=2,
                line_total_minor=25000,
                allocations=[
                    BillAllocationWrite(participant_client_id="liza", weight=1),
                    BillAllocationWrite(participant_client_id="ken", weight=1),
                ],
            ),
        ],
        adjustments=[
            BillAdjustmentWrite(
                label="Promo Voucher",
                amount_minor=-15000,
                distribution="proportional",
            ),
            BillAdjustmentWrite(
                label="Delivery Fee",
                amount_minor=5900,
                distribution="equal",
            ),
        ],
        paid_by_client_id="marco",
        included_tax_minor=None,
        printed_total_minor=91400,
    )

    grocery_unassigned = SplitPreviewRequest(
        participants=[
            SplitPreviewParticipant(client_id="jay", name="Jay"),
            SplitPreviewParticipant(client_id="mia", name="Mia"),
        ],
        items=[
            BillItemWrite(
                name="Oat Milk (2-pack)",
                quantity=1,
                line_total_minor=898,
                allocations=[
                    BillAllocationWrite(participant_client_id="jay", weight=1),
                    BillAllocationWrite(participant_client_id="mia", weight=1),
                ],
            ),
            BillItemWrite(
                name="Avocados",
                quantity=4,
                line_total_minor=600,
                allocations=[
                    BillAllocationWrite(participant_client_id="mia", weight=1),
                ],
            ),
            BillItemWrite(
                name="Mixed Snacks (Unassigned)",
                quantity=1,
                line_total_minor=502,
                allocations=[],
            ),
        ],
        adjustments=[
            BillAdjustmentWrite(
                label="Sales Tax (8%)",
                amount_minor=160,
                distribution="proportional",
            ),
        ],
        paid_by_client_id="jay",
        included_tax_minor=None,
        printed_total_minor=2150,
    )

    return [
        DemoBill(
            slug="ph-vat-dinner",
            title="Manam Dinner — BGC",
            description="VAT-inclusive dinner (info-only tax), 10% service charge, and 3-way ties.",
            bill_date=date(2026, 2, 14),
            currency="PHP",
            payment_note="GCash 0917-555-0142 (Ana)",
            draft=ph_dinner,
            split=preview_split(ph_dinner),
        ),
        DemoBill(
            slug="coffee-run-promo",
            title="Team Coffee Run",
            description=(
                "Multi-quantity weights, promo discount, delivery fee, and a zero-item friend."
            ),
            bill_date=date(2026, 2, 18),
            currency="PHP",
            payment_note="Maya 0918-555-0199 (Marco)",
            draft=coffee_run,
            split=preview_split(coffee_run),
        ),
        DemoBill(
            slug="grocery-unassigned",
            title="Weekend Grocery Run",
            description=(
                "Unassigned item absorbing proportional tax plus a reconciliation mismatch."
            ),
            bill_date=date(2026, 2, 20),
            currency="USD",
            payment_note="Venmo @jay-splits",
            draft=grocery_unassigned,
            split=preview_split(grocery_unassigned),
        ),
    ]
