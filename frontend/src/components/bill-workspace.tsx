"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { MobileTotalBar } from "@/components/mobile-total-bar";
import { ReceiptLedger } from "@/components/receipt-ledger";
import { ReceiptUploadCard } from "@/components/receipt-upload-card";
import { SplitBreakdown } from "@/components/split-breakdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  apiClient,
  extractApiError,
  type BillDetailResponse,
  type BillWriteRequest,
  type ParticipantSplit,
  type ProfileResponse,
  type ReceiptScanResponse,
  type SplitPreviewRequest,
  type SplitResult,
} from "@/lib/api/client";
import {
  SUPPORTED_CURRENCIES,
  formatMinor,
  formatMinorInput,
  parseMinorInput,
  type Currency,
} from "@/lib/money";
import { getParticipantColor } from "@/lib/participant-colors";
import { cn } from "cn";

interface DraftParticipant {
  clientId: string;
  id: string | null;
  name: string;
  isPaid: boolean;
  paidAt: string | null;
  paidAmountMinor: number | null;
}

interface DraftAllocation {
  participantClientId: string;
  weight: number;
}

interface DraftItem {
  localId: string;
  name: string;
  quantity: number;
  lineTotalInput: string;
  allocations: DraftAllocation[];
}

interface DraftAdjustment {
  localId: string;
  label: string;
  amountInput: string;
  distribution: "proportional" | "equal";
}

interface BillDraftState {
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

interface BillWorkspaceProps {
  mode: "new" | "edit";
  profile: ProfileResponse;
  initialBill?: BillDetailResponse;
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildInitialNewDraft(profile: ProfileResponse): BillDraftState {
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

function draftFromBillDetail(bill: BillDetailResponse): BillDraftState {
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
      quantity: item.quantity,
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

function splitSignature(s: SplitResult): string {
  return `${s.computed_total_minor}|${s.reconciliation_delta_minor ?? ""}|${s.unassigned.total_minor}|${s.participants.map((p) => `${p.sort_order}:${p.total_minor}:${p.owes_minor}:${p.is_payer}`).join(",")}`;
}

function emptySplitResult(): SplitResult {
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

function toPreviewPayload(draft: BillDraftState): SplitPreviewRequest {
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
      quantity: Math.max(1, Math.trunc(item.quantity || 1)),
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

function validateAndBuildWriteRequest(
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
    const qty = Math.trunc(item.quantity);
    if (!Number.isFinite(qty) || qty < 1) {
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

export function BillWorkspace({
  mode,
  profile,
  initialBill,
}: BillWorkspaceProps) {
  const router = useRouter();

  const [newStep, setNewStep] = useState<"upload" | "editor">(
    mode === "new" ? "upload" : "editor",
  );
  const [activeTab, setActiveTab] = useState<"assign" | "edit">(
    mode === "edit" ? "assign" : "edit",
  );
  const [billMeta, setBillMeta] = useState<{
    id: string;
    shareSlug: string;
    isPublic: boolean;
  } | null>(
    initialBill
      ? {
          id: initialBill.id,
          shareSlug: initialBill.share_slug,
          isPublic: initialBill.is_public,
        }
      : null,
  );

  const [draft, setDraft] = useState<BillDraftState>(() =>
    initialBill ? draftFromBillDetail(initialBill) : buildInitialNewDraft(profile),
  );
  const [split, setSplit] = useState<SplitResult>(() =>
    initialBill ? initialBill.split : emptySplitResult(),
  );
  const [isDirty, setIsDirty] = useState(mode === "new");
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);

  const [ocrWarnings, setOcrWarnings] = useState<string[]>([]);
  const [newPersonName, setNewPersonName] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [togglingParticipantId, setTogglingParticipantId] = useState<
    string | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [sharingBusy, setSharingBusy] = useState(false);
  const [pendingShareConfirm, setPendingShareConfirm] = useState<
    null | "enable" | "copy"
  >(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const draftRef = useRef<BillDraftState>(draft);
  const isDirtyRef = useRef(isDirty);
  const lastSplitSigRef = useRef<string | null>(
    initialBill ? splitSignature(initialBill.split) : null,
  );

  useEffect(() => {
    draftRef.current = draft;
    isDirtyRef.current = isDirty;
  }, [draft, isDirty]);

  const cancelPendingPreview = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (previewAbortRef.current) {
      previewAbortRef.current.abort();
      previewAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelPendingPreview();
  }, [cancelPendingPreview]);

  const hasUnsavedContent =
    isDirty &&
    (billMeta !== null ||
      draft.title.trim().length > 0 ||
      draft.items.length > 0 ||
      draft.adjustments.length > 0);

  useEffect(() => {
    if (!hasUnsavedContent) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedContent]);

  const schedulePreview = useCallback(
    (nextDraft: BillDraftState, delayMs = 220) => {
      cancelPendingPreview();
      setIsPreviewing(true);
      setPreviewError(null);

      debounceRef.current = setTimeout(() => {
        const controller = new AbortController();
        previewAbortRef.current = controller;

        void (async () => {
          try {
            const payload = toPreviewPayload(nextDraft);
            const { data, error, response } = await apiClient.POST(
              "/api/v1/split/preview",
              {
                body: payload,
                signal: controller.signal,
              },
            );
            if (controller.signal.aborted) return;

            if (response.ok && data) {
              const nextSig = splitSignature(data);
              if (
                lastSplitSigRef.current !== null &&
                lastSplitSigRef.current !== nextSig
              ) {
                setPulseKey((k) => k + 1);
              }
              lastSplitSigRef.current = nextSig;
              setSplit(data);
              setPreviewError(null);
            } else {
              setPreviewError(
                extractApiError(error, "Could not update totals right now."),
              );
            }
          } catch {
            if (controller.signal.aborted) return;
            setPreviewError("Connection lost while updating totals.");
          } finally {
            if (!controller.signal.aborted) {
              setIsPreviewing(false);
            }
          }
        })();
      }, delayMs);
    },
    [cancelPendingPreview],
  );

  const updateDraft = (
    updater: (prev: BillDraftState) => BillDraftState,
    preview: "none" | "typing" | "instant" = "instant",
  ) => {
    const next = updater(draftRef.current);
    draftRef.current = next;
    isDirtyRef.current = true;
    setDraft(next);
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
    setActionError(null);
    setPendingShareConfirm(null);
    if (preview !== "none") {
      schedulePreview(next, preview === "typing" ? 450 : 220);
    }
  };

  const handleScanned = (result: ReceiptScanResponse) => {
    const r = result.receipt;
    const ownerClientId = makeId();
    const scannedDraft: BillDraftState = {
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
        quantity: item.quantity,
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

    setOcrWarnings(r.warnings ?? []);
    setDraft(scannedDraft);
    setIsDirty(true);
    setNewStep("editor");
    setActiveTab("assign");
    schedulePreview(scannedDraft);
  };

  const handleStartManual = () => {
    const fresh = buildInitialNewDraft(profile);
    setOcrWarnings([]);
    setDraft(fresh);
    setIsDirty(true);
    setNewStep("editor");
    setActiveTab("edit");
    schedulePreview(fresh);
  };

  const handleToggleAllocation = (
    itemIndex: number,
    participantClientId: string,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => {
        if (idx !== itemIndex) return item;
        const exists = item.allocations.some(
          (a) => a.participantClientId === participantClientId,
        );
        return {
          ...item,
          allocations: exists
            ? item.allocations.filter(
                (a) => a.participantClientId !== participantClientId,
              )
            : [...item.allocations, { participantClientId, weight: 1 }],
        };
      }),
    }));
  };

  const handleChangeWeight = (
    itemIndex: number,
    participantClientId: string,
    nextWeight: number,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => {
        if (idx !== itemIndex) return item;
        return {
          ...item,
          allocations:
            nextWeight <= 0
              ? item.allocations.filter(
                  (a) => a.participantClientId !== participantClientId,
                )
              : item.allocations.map((a) =>
                  a.participantClientId === participantClientId
                    ? { ...a, weight: nextWeight }
                    : a,
                ),
        };
      }),
    }));
  };

  const handleChangePayer = (participantClientId: string) => {
    updateDraft((prev) => ({
      ...prev,
      paidByClientId: participantClientId,
      participants: prev.participants.map((p) =>
        p.clientId === participantClientId
          ? { ...p, isPaid: false, paidAt: null, paidAmountMinor: null }
          : p,
      ),
    }));
  };

  const handleAddParticipant = () => {
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    setNewPersonName("");
    updateDraft((prev) => {
      const nextClientId = makeId();
      return {
        ...prev,
        paidByClientId: prev.paidByClientId ?? nextClientId,
        participants: [
          ...prev.participants,
          {
            clientId: nextClientId,
            id: null,
            name: trimmed,
            isPaid: false,
            paidAt: null,
            paidAmountMinor: null,
          },
        ],
      };
    });
  };

  const handleMoveParticipant = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    updateDraft((prev) => {
      if (target < 0 || target >= prev.participants.length) return prev;
      const next = [...prev.participants];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, participants: next };
    });
  };

  const handleRemoveParticipant = (clientId: string) => {
    updateDraft((prev) => {
      const remaining = prev.participants.filter((p) => p.clientId !== clientId);
      return {
        ...prev,
        participants: remaining,
        paidByClientId:
          prev.paidByClientId === clientId
            ? (remaining[0]?.clientId ?? null)
            : prev.paidByClientId,
        items: prev.items.map((item) => ({
          ...item,
          allocations: item.allocations.filter(
            (a) => a.participantClientId !== clientId,
          ),
        })),
      };
    });
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaveSuccess(null);
    setActionError(null);

    const validated = validateAndBuildWriteRequest(draft);
    if (!validated.ok) {
      setSaveError(validated.message);
      setActiveTab("edit");
      return;
    }

    setSaving(true);
    cancelPendingPreview();

    try {
      if (billMeta) {
        const { data, error, response } = await apiClient.PUT(
          "/api/v1/bills/{bill_id}",
          {
            params: { path: { bill_id: billMeta.id } },
            body: validated.payload,
          },
        );
        if (!response.ok || !data) {
          setSaveError(extractApiError(error, "Could not save this bill."));
          return;
        }
        const nextDraft = draftFromBillDetail(data);
        draftRef.current = nextDraft;
        isDirtyRef.current = false;
        lastSplitSigRef.current = splitSignature(data.split);
        setDraft(nextDraft);
        setSplit(data.split);
        setBillMeta({
          id: data.id,
          shareSlug: data.share_slug,
          isPublic: data.is_public,
        });
        setIsDirty(false);
        setSaveSuccess("Changes saved.");
        setTimeout(() => setSaveSuccess(null), 2500);
      } else {
        const { data, error, response } = await apiClient.POST("/api/v1/bills", {
          body: validated.payload,
        });
        if (!response.ok || !data) {
          setSaveError(extractApiError(error, "Could not create this bill."));
          return;
        }
        // Reset before navigating so Next.js 16 Cache Components (<Activity>)
        // never restores the just-saved bill when revisiting /bills/new.
        const freshDraft = buildInitialNewDraft(profile);
        draftRef.current = freshDraft;
        isDirtyRef.current = true;
        setNewStep("upload");
        setActiveTab("edit");
        setDraft(freshDraft);
        setSplit(emptySplitResult());
        setOcrWarnings([]);
        setNewPersonName("");
        setPreviewError(null);
        setSaveError(null);
        setSaveSuccess(null);
        setIsDirty(true);
        lastSplitSigRef.current = null;
        router.replace(`/bills/${data.id}`);
      }
    } catch {
      setSaveError("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const findParticipantDbId = (splitParticipantId: string): string | null => {
    const match = draft.participants.find(
      (p) => p.clientId === splitParticipantId || p.id === splitParticipantId,
    );
    return match?.id ?? null;
  };

  const handleTogglePaid = async (person: ParticipantSplit) => {
    if (!billMeta || isDirty || person.is_payer) return;
    const dbId = findParticipantDbId(person.participant_id);
    if (!dbId) return;

    setTogglingParticipantId(dbId);
    setActionError(null);

    try {
      const { data, error, response } = await apiClient.PATCH(
        "/api/v1/bills/{bill_id}/participants/{participant_id}/payment",
        {
          params: { path: { bill_id: billMeta.id, participant_id: dbId } },
          body: { is_paid: !person.is_paid },
        },
      );
      if (!response.ok || !data) {
        setActionError(
          extractApiError(error, "Could not update payment status."),
        );
        return;
      }
      if (isDirtyRef.current) {
        const updated = data.participants.find((p) => p.id === dbId);
        if (updated) {
          const next = {
            ...draftRef.current,
            participants: draftRef.current.participants.map((p) =>
              p.id === dbId
                ? {
                    ...p,
                    isPaid: updated.is_paid,
                    paidAt: updated.paid_at,
                    paidAmountMinor: updated.paid_amount_minor,
                  }
                : p,
            ),
          };
          draftRef.current = next;
          setDraft(next);
        }
        return;
      }
      const nextDraft = draftFromBillDetail(data);
      draftRef.current = nextDraft;
      lastSplitSigRef.current = splitSignature(data.split);
      setDraft(nextDraft);
      setSplit(data.split);
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setTogglingParticipantId(null);
    }
  };

  const hasUnassigned =
    split.unassigned.total_minor !== 0 || split.unassigned.items.length > 0;
  const delta = split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;

  const warningMessage = useMemo(() => {
    const parts: string[] = [];
    if (hasUnassigned) {
      parts.push(
        `${formatMinor(split.unassigned.total_minor, draft.currency)} still needs a name`,
      );
    }
    if (hasDelta && delta !== null) {
      parts.push(
        `receipt total is off by ${formatMinor(delta, draft.currency, { signed: true })}`,
      );
    }
    if (parts.length === 0) return null;
    return `Heads up: ${parts.join(" and ")}. Share anyway?`;
  }, [hasUnassigned, hasDelta, delta, split.unassigned.total_minor, draft.currency]);

  const applySharingUpdate = async (body: {
    is_public?: boolean | null;
    rotate_slug?: boolean;
  }) => {
    if (!billMeta || isDirty) return;
    setSharingBusy(true);
    setActionError(null);
    try {
      const { data, error, response } = await apiClient.PATCH(
        "/api/v1/bills/{bill_id}/sharing",
        {
          params: { path: { bill_id: billMeta.id } },
          body: {
            is_public: body.is_public,
            rotate_slug: body.rotate_slug ?? false,
          },
        },
      );
      if (!response.ok || !data) {
        setActionError(
          extractApiError(error, "Could not update share settings."),
        );
        return;
      }
      setBillMeta((prev) =>
        prev
          ? {
              ...prev,
              shareSlug: data.share_slug,
              isPublic: data.is_public,
            }
          : prev,
      );
      setPendingShareConfirm(null);
      setConfirmRotate(false);
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setSharingBusy(false);
    }
  };

  const getShareUrl = () => {
    if (!billMeta) return "";
    if (typeof window === "undefined") return `/s/${billMeta.shareSlug}`;
    return `${window.location.origin}/s/${billMeta.shareSlug}`;
  };

  const copyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      setLinkCopied(true);
      setPendingShareConfirm(null);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setActionError("Could not copy the share link.");
    }
  };

  const handleDeleteBill = async () => {
    if (!billMeta) return;
    setDeleting(true);
    setActionError(null);
    try {
      const { error, response } = await apiClient.DELETE(
        "/api/v1/bills/{bill_id}",
        {
          params: { path: { bill_id: billMeta.id } },
        },
      );
      if (!response.ok) {
        setActionError(extractApiError(error, "Could not delete this bill."));
        return;
      }
      router.replace("/bills");
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const previewDraft = useMemo(() => toPreviewPayload(draft), [draft]);

  const renderPaidAction = billMeta
    ? (person: ParticipantSplit) => {
        if (person.is_payer) return null;
        const dbId = findParticipantDbId(person.participant_id);
        const busy = dbId !== null && togglingParticipantId === dbId;
        const disabled = isDirty || busy || !dbId;

        return (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleTogglePaid(person)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55",
                person.is_paid
                  ? "border-border bg-muted text-foreground hover:bg-card"
                  : "border-primary bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]",
              )}
            >
              {busy ? (
                "Updating…"
              ) : person.is_paid ? (
                <>Mark unpaid</>
              ) : (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>Mark paid</span>
                </>
              )}
            </button>
            {isDirty ? (
              <span className="text-[11px] text-muted-foreground">
                Save changes first
              </span>
            ) : null}
          </div>
        );
      }
    : undefined;

  if (mode === "new" && newStep === "upload") {
    return (
      <div className="mx-auto w-full max-w-[720px] px-4 py-8 pb-16 sm:px-5">
        <Link
          href="/bills"
          className="mb-5 inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>My bills</span>
        </Link>

        <ReceiptUploadCard
          onScanned={handleScanned}
          onStartManual={handleStartManual}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-28 pt-5 sm:px-5 lg:pb-16">
      {/* Top workspace bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/bills"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Bills</span>
          </Link>
          {isDirty ? (
            <span className="inline-flex items-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-warn-fg)]">
              Unsaved changes
            </span>
          ) : saveSuccess ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-paid-fg)]">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {saveSuccess}
            </span>
          ) : null}
        </div>

        <Button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_22px_-12px_rgba(0,0,0,0.3)] hover:bg-[var(--primary-hover)]"
        >
          <Save className="size-4" aria-hidden="true" />
          <span>
            {saving
              ? "Saving…"
              : billMeta
                ? "Save changes"
                : "Save bill"}
          </span>
        </Button>
      </div>

      {saveError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {previewError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{previewError}</span>
        </div>
      ) : null}

      {ocrWarnings.length > 0 ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <strong className="block font-semibold">
              Quick scan check
            </strong>
            <ul className="list-disc space-y-0.5 pl-4 text-xs opacity-95">
              {ocrWarnings.map((warning, idx) => (
                <li key={idx}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
        {/* Left column: Assign vs Edit tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as "assign" | "edit")}
          className="gap-4"
        >
          <TabsList className="grid w-full grid-cols-2 rounded-full bg-muted p-1 group-data-horizontal/tabs:h-[46px]">
            <TabsTrigger
              value="assign"
              className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
            >
              Assign items
            </TabsTrigger>
            <TabsTrigger
              value="edit"
              className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
            >
              Edit receipt
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assign" className="space-y-3">
            <ReceiptLedger
              title={draft.title || "Untitled bill"}
              billDate={draft.billDate}
              currency={draft.currency}
              draft={previewDraft}
              split={split}
              onToggleAllocation={handleToggleAllocation}
              onChangeWeight={handleChangeWeight}
              onChangePayer={handleChangePayer}
              headerAction={
                <button
                  type="button"
                  onClick={() => setActiveTab("edit")}
                  className="inline-flex min-h-9 items-center rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Edit items
                </button>
              }
            />
          </TabsContent>

          <TabsContent value="edit" className="space-y-5">
            {/* Bill details */}
            <section className="shadow-card space-y-4 rounded-[22px] border border-border bg-card p-5">
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
                Bill details
              </h2>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label
                    htmlFor="bill-title"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Title
                  </Label>
                  <Input
                    id="bill-title"
                    maxLength={200}
                    value={draft.title}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({ ...prev, title: e.target.value }),
                        "none",
                      )
                    }
                    placeholder="Manam Dinner, BGC"
                    className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="bill-date"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Date
                  </Label>
                  <Input
                    id="bill-date"
                    type="date"
                    value={draft.billDate}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({
                          ...prev,
                          billDate: e.target.value,
                        }),
                        "none",
                      )
                    }
                    className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="bill-currency"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Currency
                  </Label>
                  <select
                    id="bill-currency"
                    value={draft.currency}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({
                          ...prev,
                          currency: e.target.value as Currency,
                        }),
                        "none",
                      )
                    }
                    className="h-[46px] w-full rounded-[14px] border border-input bg-background px-3.5 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {SUPPORTED_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="printed-total"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Printed total{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="printed-total"
                    inputMode="decimal"
                    value={draft.printedTotalInput}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({
                          ...prev,
                          printedTotalInput: e.target.value,
                        }),
                        "typing",
                      )
                    }
                    placeholder="1525.00"
                    className="tabular-money h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="included-vat"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Incl. VAT (info){" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <Input
                    id="included-vat"
                    inputMode="decimal"
                    value={draft.includedTaxInput}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({
                          ...prev,
                          includedTaxInput: e.target.value,
                        }),
                        "typing",
                      )
                    }
                    placeholder="148.93"
                    className="tabular-money h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label
                    htmlFor="payment-note"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Payment note{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </Label>
                  <textarea
                    id="payment-note"
                    rows={2}
                    maxLength={500}
                    value={draft.paymentNote}
                    onChange={(e) =>
                      updateDraft(
                        (prev) => ({
                          ...prev,
                          paymentNote: e.target.value,
                        }),
                        "none",
                      )
                    }
                    placeholder="GCash 0917 000 0000 · Juan D."
                    className="w-full resize-none rounded-[14px] border border-input bg-background px-3.5 py-2.5 text-[15px] leading-snug text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </div>
            </section>

            {/* People */}
            <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
                  People
                </h2>
                <span className="text-xs text-muted-foreground">
                  Order breaks rounding ties
                </span>
              </div>

              <div className="space-y-2">
                {draft.participants.map((p, idx) => {
                  const color = getParticipantColor(idx);
                  const isPayer = draft.paidByClientId === p.clientId;
                  return (
                    <div
                      key={p.clientId}
                      className="flex items-center gap-2 rounded-[14px] border border-border bg-background p-2"
                    >
                      <span
                        style={{ backgroundColor: color.solid }}
                        className="size-3 shrink-0 rounded-full ml-1.5"
                        aria-hidden="true"
                      />
                      <Input
                        aria-label={`Person ${idx + 1} name`}
                        maxLength={120}
                        value={p.name}
                        onChange={(e) =>
                          updateDraft(
                            (prev) => ({
                              ...prev,
                              participants: prev.participants.map((item) =>
                                item.clientId === p.clientId
                                  ? { ...item, name: e.target.value }
                                  : item,
                              ),
                            }),
                            "typing",
                          )
                        }
                        className="h-10 flex-1 border-0 bg-transparent px-1.5 text-[15px] font-medium focus-visible:ring-1"
                      />
                      <button
                        type="button"
                        onClick={() => handleChangePayer(p.clientId)}
                        aria-pressed={isPayer}
                        className={cn(
                          "inline-flex min-h-8 shrink-0 items-center rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors",
                          isPayer
                            ? "border-foreground bg-foreground text-white"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                        )}
                      >
                        Payer
                      </button>
                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          disabled={idx === 0}
                          aria-label={`Move ${p.name} up`}
                          onClick={() => handleMoveParticipant(idx, -1)}
                          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.participants.length - 1}
                          aria-label={`Move ${p.name} down`}
                          onClick={() => handleMoveParticipant(idx, 1)}
                          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${p.name}`}
                          onClick={() => handleRemoveParticipant(p.clientId)}
                          className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <Input
                  placeholder="Add a friend's name"
                  maxLength={120}
                  value={newPersonName}
                  onChange={(e) => setNewPersonName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddParticipant();
                    }
                  }}
                  className="h-11 flex-1 rounded-[14px] bg-background px-3.5 text-[15px]"
                />
                <Button
                  type="button"
                  onClick={handleAddParticipant}
                  disabled={!newPersonName.trim()}
                  className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Add</span>
                </Button>
              </div>
            </section>

            {/* Items */}
            <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
                    Items
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Line total is the combined price for that row, not per piece.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      items: [
                        ...prev.items,
                        {
                          localId: makeId(),
                          name: "",
                          quantity: 1,
                          lineTotalInput: "",
                          allocations: [],
                        },
                      ],
                    }))
                  }
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Add item</span>
                </button>
              </div>

              {draft.items.length === 0 ? (
                <p className="rounded-[14px] border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                  No items yet. Tap &ldquo;Add item&rdquo; above.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div
                    aria-hidden="true"
                    className="hidden grid-cols-[minmax(0,1fr)_72px_108px_36px] gap-2 px-2 text-[11px] font-semibold text-muted-foreground sm:grid"
                  >
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Line total</span>
                    <span />
                  </div>
                  {draft.items.map((item, idx) => (
                    <div
                      key={item.localId}
                      className="grid grid-cols-[minmax(0,1fr)_72px_108px_auto] items-center gap-2 rounded-[14px] border border-border bg-background p-2 max-sm:grid-cols-2"
                    >
                      <div className="space-y-1 max-sm:col-span-2">
                        <span
                          aria-hidden="true"
                          className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                        >
                          Item
                        </span>
                        <Input
                          aria-label={`Item ${idx + 1} name`}
                          placeholder="Item name"
                          maxLength={200}
                          value={item.name}
                          onChange={(e) =>
                            updateDraft(
                              (prev) => ({
                                ...prev,
                                items: prev.items.map((row) =>
                                  row.localId === item.localId
                                    ? { ...row, name: e.target.value }
                                    : row,
                                ),
                              }),
                              "typing",
                            )
                          }
                          className="h-10 rounded-[10px] bg-card px-3 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <span
                          aria-hidden="true"
                          className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                        >
                          Qty
                        </span>
                        <Input
                          aria-label={`Item ${idx + 1} quantity`}
                          type="number"
                          min={1}
                          step={1}
                          value={item.quantity}
                          onChange={(e) =>
                            updateDraft(
                              (prev) => ({
                                ...prev,
                                items: prev.items.map((row) =>
                                  row.localId === item.localId
                                    ? {
                                        ...row,
                                        quantity: Math.max(
                                          1,
                                          Number.parseInt(e.target.value, 10) ||
                                            1,
                                        ),
                                      }
                                    : row,
                                ),
                              }),
                              "typing",
                            )
                          }
                          className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <span
                          aria-hidden="true"
                          className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                        >
                          Line total
                        </span>
                        <Input
                          aria-label={`Item ${idx + 1} line total`}
                          inputMode="decimal"
                          placeholder="0.00"
                          value={item.lineTotalInput}
                          onChange={(e) =>
                            updateDraft(
                              (prev) => ({
                                ...prev,
                                items: prev.items.map((row) =>
                                  row.localId === item.localId
                                    ? { ...row, lineTotalInput: e.target.value }
                                    : row,
                                ),
                              }),
                              "typing",
                            )
                          }
                          className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove item ${item.name || idx + 1}`}
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            items: prev.items.filter(
                              (row) => row.localId !== item.localId,
                            ),
                          }))
                        }
                        className="inline-flex size-9 items-center justify-center justify-self-end rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] max-sm:col-span-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Adjustments */}
            <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
                    Charges &amp; discounts
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Use negative amounts for discounts (e.g. -50.00).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      adjustments: [
                        ...prev.adjustments,
                        {
                          localId: makeId(),
                          label: "",
                          amountInput: "",
                          distribution: "proportional",
                        },
                      ],
                    }))
                  }
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>

              {draft.adjustments.length === 0 ? (
                <p className="rounded-[14px] border border-dashed border-border py-5 text-center text-sm text-muted-foreground">
                  No service charges, delivery fees, or discounts.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draft.adjustments.map((adj, idx) => (
                    <div
                      key={adj.localId}
                      className="grid grid-cols-[minmax(0,1fr)_108px_126px_auto] items-center gap-2 rounded-[14px] border border-border bg-background p-2 max-sm:grid-cols-2"
                    >
                      <Input
                        aria-label={`Adjustment ${idx + 1} label`}
                        placeholder="Service charge"
                        maxLength={120}
                        value={adj.label}
                        onChange={(e) =>
                          updateDraft(
                            (prev) => ({
                              ...prev,
                              adjustments: prev.adjustments.map((row) =>
                                row.localId === adj.localId
                                  ? { ...row, label: e.target.value }
                                  : row,
                              ),
                            }),
                            "typing",
                          )
                        }
                        className="h-10 rounded-[10px] bg-card px-3 text-sm max-sm:col-span-2"
                      />
                      <Input
                        aria-label={`Adjustment ${idx + 1} amount`}
                        inputMode="text"
                        placeholder="-50.00"
                        value={adj.amountInput}
                        onChange={(e) =>
                          updateDraft(
                            (prev) => ({
                              ...prev,
                              adjustments: prev.adjustments.map((row) =>
                                row.localId === adj.localId
                                  ? { ...row, amountInput: e.target.value }
                                  : row,
                              ),
                            }),
                            "typing",
                          )
                        }
                        className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                      />
                      <select
                        aria-label={`Adjustment ${idx + 1} split mode`}
                        value={adj.distribution}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            adjustments: prev.adjustments.map((row) =>
                              row.localId === adj.localId
                                ? {
                                    ...row,
                                    distribution: e.target.value as
                                      | "proportional"
                                      | "equal",
                                  }
                                : row,
                            ),
                          }))
                        }
                        className="h-10 rounded-[10px] border border-input bg-card px-2 text-xs font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <option value="proportional">Proportional</option>
                        <option value="equal">Equal</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Remove adjustment ${adj.label || idx + 1}`}
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            adjustments: prev.adjustments.filter(
                              (row) => row.localId !== adj.localId,
                            ),
                          }))
                        }
                        className="inline-flex size-9 items-center justify-center justify-self-end rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] max-sm:col-span-2"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </TabsContent>
        </Tabs>

        {/* Right column: desktop Split Breakdown + Share & Delete */}
        <div className={cn("space-y-4", !billMeta && "hidden lg:block")}>
          <div className="hidden lg:block">
            <SplitBreakdown
              split={split}
              currency={draft.currency}
              title={draft.title || "Untitled bill"}
              billDate={draft.billDate}
              paymentNote={draft.paymentNote || null}
              isUpdating={isPreviewing}
              pulseKey={pulseKey}
              renderParticipantAction={renderPaidAction}
              copyWarningMessage={warningMessage}
            />
          </div>

          {/* Share & Manage (only on saved bills) */}
          {billMeta ? (
            <section className="shadow-card space-y-3 rounded-[22px] border border-border bg-card p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Link2
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  <h2 className="text-[15px] font-bold text-foreground">
                    Share link
                  </h2>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    billMeta.isPublic
                      ? "border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-fg)]"
                      : "border-border bg-muted text-muted-foreground",
                  )}
                >
                  {billMeta.isPublic ? "Public" : "Private"}
                </span>
              </div>

              {isDirty ? (
                <p className="rounded-[12px] bg-muted px-3 py-2 text-xs text-muted-foreground">
                  Save changes first to update Paid status or sharing.
                </p>
              ) : null}

              {pendingShareConfirm ? (
                <div className="space-y-2.5 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
                  <p>{warningMessage}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingShareConfirm === "enable") {
                          void applySharingUpdate({ is_public: true });
                        } else {
                          void copyShareUrl();
                        }
                      }}
                      className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                    >
                      Share anyway
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingShareConfirm(null)}
                      className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full border border-[var(--status-warn-border)] bg-white px-3 text-xs font-semibold text-[var(--status-warn-fg)] hover:bg-muted"
                    >
                      Keep editing
                    </button>
                  </div>
                </div>
              ) : null}

              {billMeta.isPublic ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1 rounded-[12px] border border-border bg-background py-1.5 pl-3 pr-1.5 text-xs text-muted-foreground">
                    <span className="min-w-0 flex-1 truncate font-mono">
                      /s/{billMeta.shareSlug}
                    </span>
                    <button
                      type="button"
                      disabled={isDirty || sharingBusy}
                      onClick={() => setConfirmRotate((prev) => !prev)}
                      title="Rotate link"
                      aria-label="Rotate share link"
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                    </button>
                    <Link
                      href={`/s/${billMeta.shareSlug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open shared link"
                      aria-label="Open shared link"
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
                    >
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>

                  {confirmRotate ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]">
                      <span>New link? Old one stops working.</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={sharingBusy}
                          onClick={() =>
                            void applySharingUpdate({ rotate_slug: true })
                          }
                          className="rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground"
                        >
                          Rotate
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRotate(false)}
                          className="rounded-full border border-[var(--status-warn-border)] bg-white px-3 py-1 font-semibold text-[var(--status-warn-fg)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={isDirty || sharingBusy}
                      onClick={() => {
                        if (warningMessage) {
                          setPendingShareConfirm("copy");
                        } else {
                          void copyShareUrl();
                        }
                      }}
                      className="min-h-10 flex-1 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                    >
                      <Copy className="size-3.5" aria-hidden="true" />
                      <span>{linkCopied ? "Link copied!" : "Copy link"}</span>
                    </Button>

                    <button
                      type="button"
                      disabled={isDirty || sharingBusy}
                      onClick={() => void applySharingUpdate({ is_public: false })}
                      className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Turn off
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Create a read-only link so friends can check what they owe
                    without logging in.
                  </p>
                  <Button
                    type="button"
                    disabled={isDirty || sharingBusy}
                    onClick={() => {
                      if (warningMessage) {
                        setPendingShareConfirm("enable");
                      } else {
                        void applySharingUpdate({ is_public: true });
                      }
                    }}
                    className="min-h-10 w-full rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                  >
                    <Link2 className="size-3.5" aria-hidden="true" />
                    <span>Turn on share link</span>
                  </Button>
                </div>
              )}
            </section>
          ) : null}

          {billMeta ? (
            confirmDelete ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger-fg)]">
                <span className="font-semibold">Delete this bill?</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteBill()}
                    className="rounded-full bg-[var(--destructive)] px-3.5 py-1.5 font-semibold text-white"
                  >
                    {deleting ? "Deleting…" : "Delete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-full border border-[var(--status-danger-border)] bg-white px-3.5 py-1.5 font-semibold text-[var(--status-danger-fg)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Delete bill</span>
                </button>
              </div>
            )
          ) : null}
        </div>
      </div>

      <MobileTotalBar
        split={split}
        currency={draft.currency}
        title={draft.title || "Untitled bill"}
        billDate={draft.billDate}
        paymentNote={draft.paymentNote || null}
        isUpdating={isPreviewing}
        renderParticipantAction={renderPaidAction}
        copyWarningMessage={warningMessage}
      />
    </div>
  );
}
