"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { ReceiptLedger } from "@/components/receipt-ledger";
import { SplitBreakdown } from "@/components/split-breakdown";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type DemoBill,
  type SplitPreviewRequest,
  type SplitResult,
} from "@/lib/api/client";
import demoBillsData from "@/lib/demo-bills.json";
import { cn } from "cn";

const DEMO_BILLS = demoBillsData as DemoBill[];

const SHORT_LABELS: Record<string, string> = {
  "ph-vat-dinner": "Manam Dinner",
  "coffee-run-promo": "Coffee Run",
  "grocery-unassigned": "Grocery Run",
};

function cloneDraft(draft: SplitPreviewRequest): SplitPreviewRequest {
  return {
    ...draft,
    participants: (draft.participants ?? []).map((p) => ({ ...p })),
    items: (draft.items ?? []).map((item) => ({
      ...item,
      allocations: (item.allocations ?? []).map((a) => ({ ...a })),
    })),
    adjustments: (draft.adjustments ?? []).map((adj) => ({ ...adj })),
  };
}

export function LiveDemoStage() {
  const [selectedSlug, setSelectedSlug] = useState<string>(DEMO_BILLS[0].slug);
  const [draft, setDraft] = useState<SplitPreviewRequest>(() =>
    cloneDraft(DEMO_BILLS[0].draft),
  );
  const [split, setSplit] = useState<SplitResult>(DEMO_BILLS[0].split);
  const [isDirty, setIsDirty] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(true);
  const [pulseKey, setPulseKey] = useState(0);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);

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
    const controller = new AbortController();
    // Silent warm-up ping so Render starts waking while the visitor explores the static demo.
    void pingHealthz(controller.signal);

    return () => {
      controller.abort();
      cancelPendingPreview();
    };
  }, [cancelPendingPreview]);

  const schedulePreview = useCallback(
    (nextDraft: SplitPreviewRequest) => {
      cancelPendingPreview();
      setIsPreviewing(true);
      setPreviewError(null);

      debounceRef.current = setTimeout(() => {
        const controller = new AbortController();
        previewAbortRef.current = controller;

        void (async () => {
          let lastError: string | null = null;
          try {
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                const result = await apiClient.POST("/api/v1/split/preview", {
                  body: nextDraft,
                  signal: controller.signal,
                });
                if (controller.signal.aborted) return;

                if (result.response.ok && result.data) {
                  setSplit(result.data);
                  setPreviewError(null);
                  setPulseKey((k) => k + 1);
                  return;
                }

                lastError = extractApiError(
                  result.error,
                  "Calculator is still waking up.",
                );
              } catch {
                if (controller.signal.aborted) return;
                lastError = "Calculator is still waking up.";
              }

              if (attempt === 0) {
                await new Promise((resolve) => setTimeout(resolve, 1500));
                if (controller.signal.aborted) return;
              }
            }

            setPreviewError(lastError ?? "Calculator is still waking up.");
          } finally {
            if (!controller.signal.aborted) {
              setIsPreviewing(false);
            }
          }
        })();
      }, 250);
    },
    [cancelPendingPreview],
  );

  const activeBill =
    DEMO_BILLS.find((b) => b.slug === selectedSlug) ?? DEMO_BILLS[0];

  const handleSelectBill = (slug: string) => {
    const target = DEMO_BILLS.find((b) => b.slug === slug);
    if (!target) return;
    cancelPendingPreview();
    setSelectedSlug(target.slug);
    setDraft(cloneDraft(target.draft));
    setSplit(target.split);
    setIsDirty(false);
    setIsPreviewing(false);
    setPreviewError(null);
  };

  const handleReset = () => {
    cancelPendingPreview();
    setDraft(cloneDraft(activeBill.draft));
    setSplit(activeBill.split);
    setIsDirty(false);
    setIsPreviewing(false);
    setPreviewError(null);
  };

  const handleToggleAllocation = (
    itemIndex: number,
    participantClientId: string,
  ) => {
    setShowHint(false);
    const nextDraft = cloneDraft(draft);
    const item = nextDraft.items?.[itemIndex];
    if (!item) return;

    const existing = item.allocations ?? [];
    const idx = existing.findIndex(
      (a) => a.participant_client_id === participantClientId,
    );
    if (idx >= 0) {
      item.allocations = existing.filter(
        (a) => a.participant_client_id !== participantClientId,
      );
    } else {
      item.allocations = [
        ...existing,
        { participant_client_id: participantClientId, weight: 1 },
      ];
    }

    setDraft(nextDraft);
    setIsDirty(true);
    schedulePreview(nextDraft);
  };

  const handleChangeWeight = (
    itemIndex: number,
    participantClientId: string,
    nextWeight: number,
  ) => {
    setShowHint(false);
    const nextDraft = cloneDraft(draft);
    const item = nextDraft.items?.[itemIndex];
    if (!item) return;

    const existing = item.allocations ?? [];
    if (nextWeight <= 0) {
      item.allocations = existing.filter(
        (a) => a.participant_client_id !== participantClientId,
      );
    } else {
      item.allocations = existing.map((a) =>
        a.participant_client_id === participantClientId
          ? { ...a, weight: nextWeight }
          : a,
      );
    }

    setDraft(nextDraft);
    setIsDirty(true);
    schedulePreview(nextDraft);
  };

  const handleChangePayer = (participantClientId: string) => {
    if (draft.paid_by_client_id === participantClientId) return;
    setShowHint(false);
    const nextDraft = cloneDraft(draft);
    nextDraft.paid_by_client_id = participantClientId;
    setDraft(nextDraft);
    setIsDirty(true);
    schedulePreview(nextDraft);
  };

  return (
    <section
      id="live-demo"
      aria-label="Live receipt splitter"
      className="mx-auto w-full max-w-[1120px] scroll-mt-[76px] px-4 pb-[72px] pt-2 sm:px-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Sample bills"
          className="-mx-4 flex max-w-full gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0"
        >
          {DEMO_BILLS.map((bill) => {
            const isSelected = bill.slug === activeBill.slug;
            const shortLabel = SHORT_LABELS[bill.slug] ?? bill.title;
            return (
              <button
                key={bill.slug}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => handleSelectBill(bill.slug)}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-[7px] rounded-full border px-4 text-[13.5px] font-semibold shadow-[0_2px_6px_rgba(0,0,0,0.04)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary",
                )}
              >
                <span>{shortLabel}</span>
                <span
                  className={cn(
                    "rounded-full px-[7px] py-0.5 text-[11px] font-semibold",
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-[rgba(11,79,68,0.08)] text-foreground",
                  )}
                >
                  {bill.currency}
                </span>
              </button>
            );
          })}
        </div>

        {isDirty ? (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Reset bill</span>
          </button>
        ) : null}
      </div>

      {previewError ? (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--status-danger-fg)]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
            <span>{previewError}</span>
          </div>
          <button
            type="button"
            disabled={isPreviewing}
            onClick={() => schedulePreview(draft)}
            className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-[var(--status-danger-border)] bg-white px-3 text-xs font-semibold text-[var(--status-danger-fg)] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* 2-col desktop (non-sticky breakdown), natural vertical flow on mobile */}
      <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
        <ReceiptLedger
          title={activeBill.title}
          billDate={activeBill.bill_date}
          currency={activeBill.currency}
          draft={draft}
          split={split}
          showHint={showHint}
          onDismissHint={() => setShowHint(false)}
          onToggleAllocation={handleToggleAllocation}
          onChangeWeight={handleChangeWeight}
          onChangePayer={handleChangePayer}
        />

        <SplitBreakdown
          split={split}
          currency={activeBill.currency}
          title={activeBill.title}
          billDate={activeBill.bill_date}
          paymentNote={activeBill.payment_note}
          isUpdating={isPreviewing}
          pulseKey={pulseKey}
        />
      </div>
    </section>
  );
}
