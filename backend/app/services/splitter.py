from app.schemas.split import (
    ParticipantItemShare,
    ParticipantSplit,
    SplitInput,
    SplitResult,
    UnassignedItem,
    UnassignedSplit,
)


def _allocate_by_weight(total_minor: int, weights: list[int]) -> list[int]:
    """Allocate total_minor using sign-aware Largest Remainder; earlier indices win ties."""
    if total_minor == 0 or not weights:
        return [0] * len(weights)

    total_weight = sum(weights)
    magnitude = abs(total_minor)
    shares: list[int] = []
    remainders: list[tuple[int, int]] = []

    # Comparing integer remainders avoids float/Decimal rounding; list order encodes sort_order.
    for idx, weight in enumerate(weights):
        base, rem = divmod(magnitude * weight, total_weight)
        shares.append(base)
        remainders.append((-rem, idx))

    leftover = magnitude - sum(shares)
    remainders.sort()
    for _, idx in remainders[:leftover]:
        shares[idx] += 1

    if total_minor < 0:
        return [-share for share in shares]
    return shares


def compute_split(data: SplitInput) -> SplitResult:
    ordered = [
        participant
        for _, participant in sorted(
            enumerate(data.participants),
            key=lambda entry: (entry[1].sort_order, entry[0]),
        )
    ]
    count = len(ordered)
    index_by_id = {p.participant_id: idx for idx, p in enumerate(ordered)}

    item_subtotals = [0] * count
    adjustments = [0] * count
    participant_items: list[list[ParticipantItemShare]] = [[] for _ in range(count)]

    unassigned_items: list[UnassignedItem] = []
    unassigned_subtotal = 0
    unassigned_adjustments = 0

    for item in data.items:
        if not item.allocations:
            unassigned_items.append(
                UnassignedItem(
                    item_id=item.item_id,
                    name=item.name,
                    line_total_minor=item.line_total_minor,
                )
            )
            unassigned_subtotal += item.line_total_minor
            continue

        # Sort allocations by participant rank so remainder ties follow sort_order ASC.
        ranked_allocs = sorted(item.allocations, key=lambda a: index_by_id[a.participant_id])
        weights = [a.weight for a in ranked_allocs]
        shares = _allocate_by_weight(item.line_total_minor, weights)

        for alloc, share in zip(ranked_allocs, shares, strict=True):
            p_idx = index_by_id[alloc.participant_id]
            item_subtotals[p_idx] += share
            participant_items[p_idx].append(
                ParticipantItemShare(
                    item_id=item.item_id,
                    name=item.name,
                    weight=alloc.weight,
                    share_minor=share,
                )
            )

    items_subtotal_minor = sum(item.line_total_minor for item in data.items)

    for adj in data.adjustments:
        if adj.distribution == "proportional":
            if items_subtotal_minor == 0:
                unassigned_adjustments += adj.amount_minor
                continue
            # Unassigned is appended last so tie-breaks always favor participants first.
            weights = [*item_subtotals, unassigned_subtotal]
            shares = _allocate_by_weight(adj.amount_minor, weights)
            for p_idx in range(count):
                adjustments[p_idx] += shares[p_idx]
            unassigned_adjustments += shares[-1]
        else:
            eligible = [p_idx for p_idx, subtotal in enumerate(item_subtotals) if subtotal > 0]
            if not eligible:
                eligible = list(range(count))
            if not eligible:
                unassigned_adjustments += adj.amount_minor
                continue
            shares = _allocate_by_weight(adj.amount_minor, [1] * len(eligible))
            for p_idx, share in zip(eligible, shares, strict=True):
                adjustments[p_idx] += share

    adjustments_total_minor = sum(adj.amount_minor for adj in data.adjustments)
    computed_total_minor = items_subtotal_minor + adjustments_total_minor
    reconciliation_delta_minor = (
        None
        if data.printed_total_minor is None
        else computed_total_minor - data.printed_total_minor
    )

    participant_splits: list[ParticipantSplit] = []
    for p_idx, p in enumerate(ordered):
        total_minor = item_subtotals[p_idx] + adjustments[p_idx]
        is_payer = data.paid_by_participant_id == p.participant_id
        owes_minor = 0 if is_payer else total_minor
        paid_drift_minor = (
            total_minor - p.paid_amount_minor
            if (not is_payer and p.is_paid and p.paid_amount_minor is not None)
            else None
        )
        participant_splits.append(
            ParticipantSplit(
                participant_id=p.participant_id,
                name=p.name,
                sort_order=p.sort_order,
                is_payer=is_payer,
                item_subtotal_minor=item_subtotals[p_idx],
                adjustments_minor=adjustments[p_idx],
                total_minor=total_minor,
                owes_minor=owes_minor,
                is_paid=p.is_paid,
                paid_at=p.paid_at,
                paid_amount_minor=p.paid_amount_minor,
                paid_drift_minor=paid_drift_minor,
                items=participant_items[p_idx],
            )
        )

    return SplitResult(
        items_subtotal_minor=items_subtotal_minor,
        adjustments_total_minor=adjustments_total_minor,
        computed_total_minor=computed_total_minor,
        printed_total_minor=data.printed_total_minor,
        reconciliation_delta_minor=reconciliation_delta_minor,
        included_tax_minor=data.included_tax_minor,
        participants=participant_splits,
        unassigned=UnassignedSplit(
            item_subtotal_minor=unassigned_subtotal,
            adjustments_minor=unassigned_adjustments,
            total_minor=unassigned_subtotal + unassigned_adjustments,
            items=unassigned_items,
        ),
    )
