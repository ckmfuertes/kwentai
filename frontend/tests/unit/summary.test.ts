import { describe, expect, it } from "vitest";
import type { SplitResult } from "@/lib/api/client";
import { formatChatSummary } from "@/lib/summary";

const SAMPLE_SPLIT: SplitResult = {
  items_subtotal_minor: 100000,
  adjustments_total_minor: 10000,
  computed_total_minor: 110000,
  printed_total_minor: 110000,
  reconciliation_delta_minor: 0,
  included_tax_minor: 10714,
  participants: [
    {
      participant_id: "p-1",
      name: "Ana",
      sort_order: 0,
      is_payer: true,
      item_subtotal_minor: 50000,
      adjustments_minor: 5000,
      total_minor: 55000,
      owes_minor: 0,
      is_paid: false,
      paid_at: null,
      paid_amount_minor: null,
      paid_drift_minor: null,
      items: [],
    },
    {
      participant_id: "p-2",
      name: "Ben",
      sort_order: 1,
      is_payer: false,
      item_subtotal_minor: 40000,
      adjustments_minor: 4000,
      total_minor: 44000,
      owes_minor: 44000,
      is_paid: false,
      paid_at: null,
      paid_amount_minor: null,
      paid_drift_minor: null,
      items: [],
    },
  ],
  unassigned: {
    item_subtotal_minor: 10000,
    adjustments_minor: 1000,
    total_minor: 11000,
    items: [{ item_id: "i-1", name: "Fries", line_total_minor: 10000 }],
  },
};

describe("formatChatSummary", () => {
  it("formats heading, payer, owes amounts, unassigned bucket, and payment note", () => {
    const text = formatChatSummary({
      title: "Manam Dinner — BGC",
      billDate: "2026-02-14",
      currency: "PHP",
      paymentNote: "GCash 0917-555-0142",
      split: SAMPLE_SPLIT,
    });

    expect(text).toBe(
      [
        "Manam Dinner, BGC (2026-02-14)",
        "Total: ₱1,100.00",
        "",
        "• Ana (paid the bill): own share ₱550.00",
        "• Ben: ₱440.00",
        "• Still needs a name: ₱110.00",
        "",
        "Send to: GCash 0917-555-0142",
      ].join("\n"),
    );
  });

  it("places multi-line payment notes on a new line", () => {
    const text = formatChatSummary({
      title: "Coffee Run",
      currency: "USD",
      paymentNote: "Venmo @ana\nZelle ana@example.com",
      split: {
        ...SAMPLE_SPLIT,
        unassigned: {
          item_subtotal_minor: 0,
          adjustments_minor: 0,
          total_minor: 0,
          items: [],
        },
      },
    });

    expect(text).toContain("Send to:\nVenmo @ana\nZelle ana@example.com");
    expect(text).not.toContain("Still needs a name");
  });
});
