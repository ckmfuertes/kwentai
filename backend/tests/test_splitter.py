from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.schemas.split import (
    SplitAdjustmentInput,
    SplitAllocationInput,
    SplitInput,
    SplitItemInput,
    SplitParticipantInput,
    SplitResult,
)
from app.services.splitter import compute_split


def _assert_invariant(result: SplitResult) -> None:
    total = sum(p.total_minor for p in result.participants) + result.unassigned.total_minor
    assert total == result.computed_total_minor
    assert (
        result.computed_total_minor == result.items_subtotal_minor + result.adjustments_total_minor
    )
    for p in result.participants:
        assert p.total_minor == p.item_subtotal_minor + p.adjustments_minor
        assert p.item_subtotal_minor == sum(item.share_minor for item in p.items)
        if p.is_payer:
            assert p.owes_minor == 0
            assert p.paid_drift_minor is None
        else:
            assert p.owes_minor == p.total_minor


def test_ph_vat_inclusive_dinner_with_service_charge_and_three_way_tie() -> None:
    data = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="c", name="Cara", sort_order=2),
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
            SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Sisig Platter",
                line_total_minor=10000,
                allocations=[
                    SplitAllocationInput(participant_id="c", weight=1),
                    SplitAllocationInput(participant_id="b", weight=1),
                    SplitAllocationInput(participant_id="a", weight=1),
                ],
            )
        ],
        adjustments=[
            SplitAdjustmentInput(
                label="10% Service Charge",
                amount_minor=1000,
                distribution="proportional",
            )
        ],
        paid_by_participant_id="a",
        included_tax_minor=1071,  # Informational only; must not alter totals
        printed_total_minor=11000,
    )

    result = compute_split(data)
    _assert_invariant(result)

    assert result.included_tax_minor == 1071
    assert result.items_subtotal_minor == 10000
    assert result.adjustments_total_minor == 1000
    assert result.computed_total_minor == 11000
    assert result.reconciliation_delta_minor == 0

    # Output is ordered by sort_order ASC; Ana (sort_order=0) gets the extra centavo on ties.
    by_id = {p.participant_id: p for p in result.participants}
    assert [p.participant_id for p in result.participants] == ["a", "b", "c"]
    assert by_id["a"].item_subtotal_minor == 3334
    assert by_id["b"].item_subtotal_minor == 3333
    assert by_id["c"].item_subtotal_minor == 3333
    assert by_id["a"].adjustments_minor == 334
    assert by_id["b"].adjustments_minor == 333
    assert by_id["c"].adjustments_minor == 333
    assert by_id["a"].owes_minor == 0
    assert by_id["b"].owes_minor == 3666
    assert by_id["c"].owes_minor == 3666


def test_multi_qty_weights_promo_delivery_and_zero_item_participant() -> None:
    data = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
            SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
            SplitParticipantInput(participant_id="c", name="Cara", sort_order=2),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Iced Latte",
                quantity=3,
                line_total_minor=45000,
                allocations=[
                    SplitAllocationInput(participant_id="a", weight=2),
                    SplitAllocationInput(participant_id="b", weight=1),
                ],
            )
        ],
        adjustments=[
            SplitAdjustmentInput(label="Promo", amount_minor=-9000, distribution="proportional"),
            SplitAdjustmentInput(label="Delivery", amount_minor=5900, distribution="equal"),
        ],
    )

    result = compute_split(data)
    _assert_invariant(result)

    by_id = {p.participant_id: p for p in result.participants}
    assert by_id["a"].item_subtotal_minor == 30000
    assert by_id["b"].item_subtotal_minor == 15000
    assert by_id["c"].item_subtotal_minor == 0

    # Equal delivery splits only across active participants (Ana & Ben); Cara pays 0.
    assert by_id["a"].adjustments_minor == -6000 + 2950
    assert by_id["b"].adjustments_minor == -3000 + 2950
    assert by_id["c"].adjustments_minor == 0
    assert by_id["c"].total_minor == 0
    assert result.unassigned.total_minor == 0


def test_partially_unassigned_proportional_adjustment_and_tie_favors_participants() -> None:
    data = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Coffee",
                line_total_minor=100,
                allocations=[SplitAllocationInput(participant_id="a", weight=1)],
            ),
            SplitItemInput(item_id="i2", name="Pastry", line_total_minor=100, allocations=[]),
        ],
        adjustments=[
            SplitAdjustmentInput(label="Fee", amount_minor=1, distribution="proportional")
        ],
        printed_total_minor=205,
    )

    result = compute_split(data)
    _assert_invariant(result)

    # 1 centavo tied 0.5 / 0.5 -> participant wins over Unassigned (+inf sort_order).
    assert result.participants[0].item_subtotal_minor == 100
    assert result.participants[0].adjustments_minor == 1
    assert result.unassigned.item_subtotal_minor == 100
    assert result.unassigned.adjustments_minor == 0
    assert result.unassigned.total_minor == 100
    assert result.reconciliation_delta_minor == -4


def test_items_subtotal_zero_routes_proportional_to_unassigned_and_equal_fallbacks() -> None:
    # Fallback 1: participants exist with 0 item subtotals -> equal splits across all participants.
    with_participants = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
            SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
        ],
        items=[],
        adjustments=[
            SplitAdjustmentInput(label="Service", amount_minor=500, distribution="proportional"),
            SplitAdjustmentInput(label="Delivery", amount_minor=301, distribution="equal"),
        ],
    )
    res1 = compute_split(with_participants)
    _assert_invariant(res1)
    assert res1.unassigned.adjustments_minor == 500
    assert res1.participants[0].adjustments_minor == 151
    assert res1.participants[1].adjustments_minor == 150

    # Fallback 2: 0 participants -> equal adjustment goes to Unassigned.
    no_participants = SplitInput(
        participants=[],
        items=[],
        adjustments=[
            SplitAdjustmentInput(label="Delivery", amount_minor=301, distribution="equal"),
        ],
    )
    res2 = compute_split(no_participants)
    _assert_invariant(res2)
    assert res2.unassigned.adjustments_minor == 301
    assert res2.unassigned.total_minor == 301


def test_negative_discount_sign_aware_tie_breaking() -> None:
    data = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
            SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
            SplitParticipantInput(participant_id="c", name="Cara", sort_order=2),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Meal",
                line_total_minor=300,
                allocations=[
                    SplitAllocationInput(participant_id="a", weight=1),
                    SplitAllocationInput(participant_id="b", weight=1),
                    SplitAllocationInput(participant_id="c", weight=1),
                ],
            )
        ],
        adjustments=[
            SplitAdjustmentInput(label="Discount", amount_minor=-100, distribution="proportional")
        ],
    )

    result = compute_split(data)
    _assert_invariant(result)
    assert [p.adjustments_minor for p in result.participants] == [-34, -33, -33]
    assert [p.total_minor for p in result.participants] == [66, 67, 67]


def test_unequal_remainders_favor_largest_remainder_over_sort_order() -> None:
    participants = [
        SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
        SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
        SplitParticipantInput(participant_id="c", name="Cara", sort_order=2),
    ]

    # 100 split 1:2:4 -> remainders 2/7, 4/7, 1/7; Ben (sort_order=1) must win the extra centavo.
    pos = compute_split(
        SplitInput(
            participants=participants,
            items=[
                SplitItemInput(
                    item_id="i1",
                    name="Shared",
                    line_total_minor=100,
                    allocations=[
                        SplitAllocationInput(participant_id="a", weight=1),
                        SplitAllocationInput(participant_id="b", weight=2),
                        SplitAllocationInput(participant_id="c", weight=4),
                    ],
                )
            ],
        )
    )
    _assert_invariant(pos)
    assert [p.item_subtotal_minor for p in pos.participants] == [14, 29, 57]

    neg = compute_split(
        SplitInput(
            participants=participants,
            items=[
                SplitItemInput(
                    item_id=f"i{idx}",
                    name=f"Item {idx}",
                    line_total_minor=subtotal,
                    allocations=[SplitAllocationInput(participant_id=p.participant_id, weight=1)],
                )
                for idx, (p, subtotal) in enumerate(zip(participants, (1, 2, 4), strict=True))
            ],
            adjustments=[
                SplitAdjustmentInput(
                    label="Voucher", amount_minor=-100, distribution="proportional"
                )
            ],
        )
    )
    _assert_invariant(neg)
    assert [p.adjustments_minor for p in neg.participants] == [-14, -29, -57]


def test_extreme_equal_discount_allows_negative_participant_totals() -> None:
    data = SplitInput(
        participants=[
            SplitParticipantInput(participant_id="a", name="Ana", sort_order=0),
            SplitParticipantInput(participant_id="b", name="Ben", sort_order=1),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Big Steak",
                line_total_minor=2000,
                allocations=[SplitAllocationInput(participant_id="a", weight=1)],
            ),
            SplitItemInput(
                item_id="i2",
                name="Water",
                line_total_minor=100,
                allocations=[SplitAllocationInput(participant_id="b", weight=1)],
            ),
        ],
        adjustments=[
            SplitAdjustmentInput(label="Mega Voucher", amount_minor=-1000, distribution="equal")
        ],
        paid_by_participant_id="a",
    )

    result = compute_split(data)
    _assert_invariant(result)

    by_id = {p.participant_id: p for p in result.participants}
    assert by_id["a"].total_minor == 1500
    assert by_id["a"].owes_minor == 0
    assert by_id["b"].total_minor == -400
    assert by_id["b"].owes_minor == -400


def test_paid_drift_states_and_payer_always_none() -> None:
    now = datetime.now(UTC)
    data = SplitInput(
        participants=[
            SplitParticipantInput(
                participant_id="payer",
                name="Payer",
                sort_order=0,
                is_paid=True,
                paid_at=now,
                paid_amount_minor=100,
            ),
            SplitParticipantInput(
                participant_id="under",
                name="Underpaid",
                sort_order=1,
                is_paid=True,
                paid_at=now,
                paid_amount_minor=900,
            ),
            SplitParticipantInput(
                participant_id="over",
                name="Overpaid",
                sort_order=2,
                is_paid=True,
                paid_at=now,
                paid_amount_minor=1200,
            ),
            SplitParticipantInput(
                participant_id="exact",
                name="Exact",
                sort_order=3,
                is_paid=True,
                paid_at=now,
                paid_amount_minor=1000,
            ),
            SplitParticipantInput(
                participant_id="unpaid",
                name="Unpaid",
                sort_order=4,
                is_paid=False,
            ),
        ],
        items=[
            SplitItemInput(
                item_id="i1",
                name="Shared",
                line_total_minor=5000,
                allocations=[
                    SplitAllocationInput(participant_id=pid, weight=1)
                    for pid in ("payer", "under", "over", "exact", "unpaid")
                ],
            )
        ],
        paid_by_participant_id="payer",
    )

    result = compute_split(data)
    _assert_invariant(result)

    by_id = {p.participant_id: p for p in result.participants}
    assert by_id["payer"].paid_drift_minor is None
    assert by_id["payer"].owes_minor == 0
    assert by_id["under"].paid_drift_minor == 100
    assert by_id["over"].paid_drift_minor == -200
    assert by_id["exact"].paid_drift_minor == 0
    assert by_id["unpaid"].paid_drift_minor is None


@pytest.mark.parametrize(
    ("num_participants", "item_totals", "adj_specs"),
    [
        (0, [0, 999], [(101, "proportional"), (-50, "equal")]),
        (1, [333, 667], [(-1000, "proportional"), (1, "equal")]),
        (3, [1, 2, 3, 4, 5], [(7, "proportional"), (-11, "proportional"), (13, "equal")]),
        (4, [10000, 10001, 0], [(-5003, "equal"), (999, "proportional")]),
        (5, [17, 19, 23, 29], [(-99, "proportional"), (103, "equal"), (-7, "equal")]),
        (7, [100] * 7, [(1, "proportional"), (-1, "proportional"), (1000, "equal")]),
    ],
)
def test_sum_invariant_matrix(
    num_participants: int,
    item_totals: list[int],
    adj_specs: list[tuple[int, str]],
) -> None:
    participants = [
        SplitParticipantInput(participant_id=f"p{i}", name=f"P{i}", sort_order=i)
        for i in range(num_participants)
    ]
    items = [
        SplitItemInput(
            item_id=f"i{idx}",
            name=f"Item {idx}",
            line_total_minor=amount,
            allocations=(
                [
                    SplitAllocationInput(
                        participant_id=f"p{(idx + j) % num_participants}",
                        weight=j + 1,
                    )
                    for j in range(min(3, num_participants))
                ]
                if num_participants > 0 and idx % 3 != 2
                else []
            ),
        )
        for idx, amount in enumerate(item_totals)
    ]
    adjustments = [
        SplitAdjustmentInput(
            label=f"Adj {idx}",
            amount_minor=amount,
            distribution="proportional" if dist == "proportional" else "equal",
        )
        for idx, (amount, dist) in enumerate(adj_specs)
    ]

    result = compute_split(
        SplitInput(participants=participants, items=items, adjustments=adjustments)
    )
    _assert_invariant(result)


def test_rejects_float_money_and_invalid_references() -> None:
    with pytest.raises(ValidationError):
        SplitItemInput(item_id="i1", name="Bad", line_total_minor=10.5)  # type: ignore[arg-type]

    with pytest.raises(ValidationError, match="Unknown paid_by_participant_id"):
        SplitInput(
            participants=[SplitParticipantInput(participant_id="a", name="Ana")],
            paid_by_participant_id="missing",
        )

    with pytest.raises(ValidationError, match="Duplicate participant_id"):
        SplitInput(
            participants=[
                SplitParticipantInput(participant_id="a", name="Ana"),
                SplitParticipantInput(participant_id="a", name="Ana 2"),
            ]
        )

    with pytest.raises(ValidationError, match="Duplicate allocation"):
        SplitInput(
            participants=[SplitParticipantInput(participant_id="a", name="Ana")],
            items=[
                SplitItemInput(
                    item_id="i1",
                    name="Coffee",
                    line_total_minor=100,
                    allocations=[
                        SplitAllocationInput(participant_id="a", weight=1),
                        SplitAllocationInput(participant_id="a", weight=2),
                    ],
                )
            ],
        )

    with pytest.raises(ValidationError, match="Unknown participant_id"):
        SplitInput(
            participants=[SplitParticipantInput(participant_id="a", name="Ana")],
            items=[
                SplitItemInput(
                    item_id="i1",
                    name="Coffee",
                    line_total_minor=100,
                    allocations=[SplitAllocationInput(participant_id="ghost", weight=1)],
                )
            ],
        )
