import type {
  BillDetailResponse,
  BillWriteRequest,
  ProfileResponse,
  ReceiptScanResponse,
  SplitPreviewRequest,
  SplitResult,
} from "@/lib/api/client";
import {
  formatMinorInput,
  parseMinorInput,
  type Currency,
} from "@/lib/money";

export interface DraftParticipant {
  clientId: string;
  id: string | null;
  name: string;
  isPaid: boolean;
  paidAt: string | null;
  paidAmountMinor: number | null;
}

export interface DraftAllocation {
  participantClientId: string;
  weight: number;
}

export interface DraftItem {
  localId: string;
  name: string;
  quantityInput: string;
  lineTotalInput: string;
  allocations: DraftAllocation[];
}

export interface DraftAdjustment {
  localId: string;
  label: string;
  amountInput: string;
  distribution: "proportional" | "equal";
}

export interface BillDraftState {
  title: string;
  billDate: string;
  currency: Currency;
  paymentNote: string;
  includedTaxInput: string;
  printedTotalInput: string;
  paidByClientId: string | null;
  participants: DraftParticipant[];
  items: DraftItem[];
  adjustments: DraftAdjustment[];
}

export function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parsePositiveIntInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
  return parsed;
}

export function buildInitialNewDraft(profile: ProfileResponse): BillDraftState {
  const ownerClientId = makeId();
  return {
    title: "",
    billDate: todayIsoDate(),
    currency: "PHP",
    paymentNote: profile.default_payment_note ?? "",
    includedTaxInput: "",
    printedTotalInput: "",
    paidByClientId: ownerClientId,
    participants: [
      {
        clientId: ownerClientId,
        id: null,
        name: profile.display_name?.trim() || "Me",
        isPaid: false,
        paidAt: null,
        paidAmountMinor: null,
      },
    ],
    items: [],
    adjustments: [],
  };
}

export function draftFromBillDetail(bill: BillDetailResponse): BillDraftState {
  const dbIdToClientId = new Map<string, string>();
  const participants: DraftParticipant[] = bill.participants.map((p) => {
    const clientId = makeId();
    dbIdToClientId.set(p.id, clientId);
    return {
      clientId,
      id: p.id,
      name: p.name,
      isPaid: p.is_paid,
      paidAt: p.paid_at,
      paidAmountMinor: p.paid_amount_minor,
    };
  });

  return {
    title: bill.title,
    billDate: bill.bill_date,
    currency: bill.currency,
    paymentNote: bill.payment_note ?? "",
    includedTaxInput:
      bill.included_tax_minor !== null
        ? formatMinorInput(bill.included_tax_minor)
        : "",
    printedTotalInput:
      bill.printed_total_minor !== null
        ? formatMinorInput(bill.printed_total_minor)
        : "",
    paidByClientId: bill.paid_by_participant_id
      ? (dbIdToClientId.get(bill.paid_by_participant_id) ?? null)
      : null,
    participants,
    items: bill.items.map((item) => ({
      localId: makeId(),
      name: item.name,
      quantityInput: String(item.quantity),
      lineTotalInput: formatMinorInput(item.line_total_minor),
      allocations: item.allocations
        .map((a) => {
          const clientId = dbIdToClientId.get(a.participant_id);
          return clientId
            ? { participantClientId: clientId, weight: a.weight }
            : null;
        })
        .filter((a): a is DraftAllocation => a !== null),
    })),
    adjustments: bill.adjustments.map((adj) => ({
      localId: makeId(),
      label: adj.label,
      amountInput: formatMinorInput(adj.amount_minor),
      distribution: adj.distribution,
    })),
  };
}

export function draftFromScannedReceipt(
  result: ReceiptScanResponse,
  profile: ProfileResponse,
): BillDraftState {
  const r = result.receipt;
  const ownerClientId = makeId();
  return {
    title: r.merchant_name?.trim() || "Scanned Receipt",
    billDate: r.receipt_date ?? todayIsoDate(),
    currency: r.currency,
    paymentNote: profile.default_payment_note ?? "",
    includedTaxInput:
      r.included_tax_minor !== null && r.included_tax_minor !== undefined
        ? formatMinorInput(r.included_tax_minor)
        : "",
    printedTotalInput:
      r.printed_total_minor !== null && r.printed_total_minor !== undefined
        ? formatMinorInput(r.printed_total_minor)
        : "",
    paidByClientId: ownerClientId,
    participants: [
      {
        clientId: ownerClientId,
        id: null,
        name: profile.display_name?.trim() || "Me",
        isPaid: false,
        paidAt: null,
        paidAmountMinor: null,
      },
    ],
    items: (r.items ?? []).map((item) => ({
      localId: makeId(),
      name: item.name,
      quantityInput: String(item.quantity),
      lineTotalInput: formatMinorInput(item.line_total_minor),
      allocations: [],
    })),
    adjustments: (r.adjustments ?? []).map((adj) => ({
      localId: makeId(),
      label: adj.label,
      amountInput: formatMinorInput(adj.amount_minor),
      distribution: adj.distribution,
    })),
  };
}

export function splitSignature(s: SplitResult): string {
  return `${s.computed_total_minor}|${s.reconciliation_delta_minor ?? ""}|${s.unassigned.total_minor}|${s.participants.map((p) => `${p.sort_order}:${p.total_minor}:${p.owes_minor}:${p.is_payer}`).join(",")}`;
}

export function emptySplitResult(): SplitResult {
  return {
    items_subtotal_minor: 0,
    adjustments_total_minor: 0,
    computed_total_minor: 0,
    printed_total_minor: null,
    reconciliation_delta_minor: null,
    included_tax_minor: null,
    participants: [],
    unassigned: {
      item_subtotal_minor: 0,
      adjustments_minor: 0,
      total_minor: 0,
      items: [],
    },
  };
}

export function toPreviewPayload(draft: BillDraftState): SplitPreviewRequest {
  const includedTaxMinor = parseMinorInput(draft.includedTaxInput, {
    allowNegative: true,
  });
  const printedTotalMinor = parseMinorInput(draft.printedTotalInput, {
    allowNegative: true,
  });

  const activeClientIds = new Set(draft.participants.map((p) => p.clientId));
  const paidByClientId =
    draft.paidByClientId && activeClientIds.has(draft.paidByClientId)
      ? draft.paidByClientId
      : null;

  return {
    participants: draft.participants.map((p) => ({
      client_id: p.clientId,
      name: p.name.trim() || "Friend",
      is_paid: p.isPaid,
      paid_at: p.paidAt,
      paid_amount_minor: p.paidAmountMinor,
    })),
    items: draft.items.map((item) => ({
      name: item.name.trim() || "Item",
      quantity: parsePositiveIntInput(item.quantityInput) ?? 1,
      line_total_minor: Math.max(0, parseMinorInput(item.lineTotalInput) ?? 0),
      allocations: item.allocations
        .filter((a) => activeClientIds.has(a.participantClientId))
        .map((a) => ({
          participant_client_id: a.participantClientId,
          weight: Math.max(1, Math.trunc(a.weight || 1)),
        })),
    })),
    adjustments: draft.adjustments.map((adj) => ({
      label: adj.label.trim() || "Adjustment",
      amount_minor:
        parseMinorInput(adj.amountInput, { allowNegative: true }) ?? 0,
      distribution: adj.distribution,
    })),
    paid_by_client_id: paidByClientId,
    included_tax_minor: includedTaxMinor,
    printed_total_minor: printedTotalMinor,
  };
}

export function validateAndBuildWriteRequest(
  draft: BillDraftState,
): { ok: true; payload: BillWriteRequest } | { ok: false; message: string } {
  const title = draft.title.trim();
  if (!title) {
    return { ok: false, message: "Please enter a bill title." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.billDate)) {
    return { ok: false, message: "Please enter a valid date (YYYY-MM-DD)." };
  }

  let includedTaxMinor: number | null = null;
  if (draft.includedTaxInput.trim()) {
    includedTaxMinor = parseMinorInput(draft.includedTaxInput, {
      allowNegative: true,
    });
    if (includedTaxMinor === null) {
      return { ok: false, message: "Incl. VAT amount looks invalid." };
    }
  }

  let printedTotalMinor: number | null = null;
  if (draft.printedTotalInput.trim()) {
    printedTotalMinor = parseMinorInput(draft.printedTotalInput, {
      allowNegative: true,
    });
    if (printedTotalMinor === null) {
      return { ok: false, message: "Printed total amount looks invalid." };
    }
  }

  const participants = [];
  const validClientIds = new Set<string>();
  for (let i = 0; i < draft.participants.length; i++) {
    const p = draft.participants[i];
    const name = p.name.trim();
    if (!name) {
      return {
        ok: false,
        message: `Person #${i + 1} needs a name.`,
      };
    }
    validClientIds.add(p.clientId);
    participants.push({
      client_id: p.clientId,
      id: p.id,
      name,
    });
  }

  const items = [];
  for (let i = 0; i < draft.items.length; i++) {
    const item = draft.items[i];
    const name = item.name.trim();
    if (!name) {
      return { ok: false, message: `Item #${i + 1} needs a name.` };
    }
    const qty = parsePositiveIntInput(item.quantityInput);
    if (qty === null) {
      return {
        ok: false,
        message: `"${name}" quantity must be at least 1.`,
      };
    }
    const lineTotalMinor = parseMinorInput(item.lineTotalInput);
    if (lineTotalMinor === null || lineTotalMinor < 0) {
      return {
        ok: false,
        message: `"${name}" needs a valid amount (e.g. 240.00).`,
      };
    }
    items.push({
      name,
      quantity: qty,
      line_total_minor: lineTotalMinor,
      allocations: item.allocations
        .filter((a) => validClientIds.has(a.participantClientId))
        .map((a) => ({
          participant_client_id: a.participantClientId,
          weight: Math.max(1, Math.trunc(a.weight || 1)),
        })),
    });
  }

  const adjustments = [];
  for (let i = 0; i < draft.adjustments.length; i++) {
    const adj = draft.adjustments[i];
    const label = adj.label.trim();
    if (!label) {
      return { ok: false, message: `Adjustment #${i + 1} needs a label.` };
    }
    const amountMinor = parseMinorInput(adj.amountInput, {
      allowNegative: true,
    });
    if (amountMinor === null) {
      return {
        ok: false,
        message: `"${label}" needs a valid amount (use - for discounts).`,
      };
    }
    adjustments.push({
      label,
      amount_minor: amountMinor,
      distribution: adj.distribution,
    });
  }

  return {
    ok: true,
    payload: {
      title,
      bill_date: draft.billDate,
      currency: draft.currency,
      included_tax_minor: includedTaxMinor,
      printed_total_minor: printedTotalMinor,
      payment_note: draft.paymentNote.trim() || null,
      paid_by_client_id:
        draft.paidByClientId && validClientIds.has(draft.paidByClientId)
          ? draft.paidByClientId
          : null,
      participants,
      items,
      adjustments,
    },
  };
}
