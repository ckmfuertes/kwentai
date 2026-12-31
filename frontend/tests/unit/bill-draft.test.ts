import { describe, expect, it } from "vitest";
import type { BillDetailResponse } from "@/lib/api/client";
import {
  draftFromBillDetail,
  parsePositiveIntInput,
  toPreviewPayload,
  validateAndBuildWriteRequest,
} from "@/lib/bill-draft";

const BILL_DETAIL: BillDetailResponse = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Dinner",
  bill_date: "2026-02-14",
  currency: "PHP",
  included_tax_minor: 12000,
  printed_total_minor: 110000,
  payment_note: "GCash 0917",
  paid_by_participant_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  share_slug: "abc123",
  is_public: true,
  created_at: "2026-02-14T12:00:00Z",
  updated_at: "2026-02-14T12:00:00Z",
  participants: [
    {
      id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      name: "Ana",
      sort_order: 0,
      is_paid: false,
      paid_at: null,
      paid_amount_minor: null,
    },
    {
      id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      name: "Ben",
      sort_order: 1,
      is_paid: true,
      paid_at: "2026-02-14T13:00:00Z",
      paid_amount_minor: 55000,
    },
  ],
  items: [
    {
      id: "iiiiiiii-iiii-iiii-iiii-iiiiiiiiiiii",
      name: "Platter",
      quantity: 2,
      line_total_minor: 100000,
      sort_order: 0,
      allocations: [
        { participant_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", weight: 1 },
        { participant_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", weight: 1 },
      ],
    },
  ],
  adjustments: [
    {
      id: "jjjjjjjj-jjjj-jjjj-jjjj-jjjjjjjjjjjj",
      label: "Service Charge",
      amount_minor: 10000,
      distribution: "proportional",
      sort_order: 0,
    },
  ],
  split: {
    items_subtotal_minor: 100000,
    adjustments_total_minor: 10000,
    computed_total_minor: 110000,
    printed_total_minor: 110000,
    reconciliation_delta_minor: 0,
    included_tax_minor: 12000,
    participants: [],
    unassigned: {
      item_subtotal_minor: 0,
      adjustments_minor: 0,
      total_minor: 0,
      items: [],
    },
  },
};

describe("bill-draft helpers", () => {
  it("parses strictly positive integer strings", () => {
    expect(parsePositiveIntInput("3")).toBe(3);
    expect(parsePositiveIntInput(" 12 ")).toBe(12);
    expect(parsePositiveIntInput("")).toBeNull();
    expect(parsePositiveIntInput("0")).toBeNull();
    expect(parsePositiveIntInput("1.5")).toBeNull();
  });

  it("preserves database participant ids and paid metadata across round-trip", () => {
    const draft = draftFromBillDetail(BILL_DETAIL);
    expect(draft.participants.map((p) => p.id)).toEqual([
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    ]);
    expect(draft.participants[1].isPaid).toBe(true);
    expect(draft.participants[1].paidAmountMinor).toBe(55000);
    expect(draft.items[0].quantityInput).toBe("2");

    const built = validateAndBuildWriteRequest(draft);
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    expect(built.payload.participants?.map((p) => p.id)).toEqual([
      "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    ]);
    expect(built.payload.paid_by_client_id).toBe(
      built.payload.participants?.[0].client_id,
    );
    expect(built.payload.items?.[0].quantity).toBe(2);
    expect(built.payload.items?.[0].line_total_minor).toBe(100000);
  });

  it("validates blank quantityInput and accepts leading-dot prices", () => {
    const draft = draftFromBillDetail(BILL_DETAIL);
    draft.items[0].quantityInput = "";
    draft.items[0].lineTotalInput = ".50";

    const preview = toPreviewPayload(draft);
    expect(preview.items?.[0].quantity).toBe(1);
    expect(preview.items?.[0].line_total_minor).toBe(50);

    const invalid = validateAndBuildWriteRequest(draft);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.message).toContain("quantity must be at least 1");
    }

    draft.items[0].quantityInput = "3";
    const valid = validateAndBuildWriteRequest(draft);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.items?.[0].quantity).toBe(3);
      expect(valid.payload.items?.[0].line_total_minor).toBe(50);
    }
  });
});
