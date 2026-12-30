"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, RefreshCw, RotateCcw } from "lucide-react";
import { ReceiptLedger } from "@/components/receipt-ledger";
import { SplitBreakdown } from "@/components/split-breakdown";
import { Button } from "@/components/ui/button";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type DemoBill,
  type SplitPreviewRequest,
  type SplitResult,
} from "@/lib/api/client";
import { cn } from "cn";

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
  const [bills, setBills] = useState<DemoBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<SplitPreviewRequest | null>(null);
  const [split, setSplit] = useState<SplitResult | null>(null);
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

  const applyLoadedBills = useCallback((data: DemoBill[]) => {
    setBills(data);
    if (data.length > 0) {
      const first = data[0];
      setSelectedSlug(first.slug);
      setDraft(cloneDraft(first.draft));
      setSplit(first.split);
      setIsDirty(false);
      setPreviewError(null);
    }
    setIsWaking(false);
    setLoading(false);
  }, []);

  const loadBills = useCallback(
    async (signal?: AbortSignal) => {
      const wakeTimer = setTimeout(() => {
        if (!signal?.aborted) setIsWaking(true);
      }, 600);

      try {
        void pingHealthz(signal);
        let res = await apiClient.GET("/api/v1/demo/bills", { signal });

        if (!res.response.ok && !signal?.aborted) {
          setIsWaking(true);
          await new Promise((resolve) => setTimeout(resolve, 1200));
          if (signal?.aborted) {
            clearTimeout(wakeTimer);
            return;
          }
          res = await apiClient.GET("/api/v1/demo/bills", { signal });
        }

        clearTimeout(wakeTimer);
        if (signal?.aborted) return;

        if (!res.response.ok || !res.data) {
          setLoadError(
            extractApiError(
              res.error,
              "Could not load the sample bills right now. Try again in a moment.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        applyLoadedBills(res.data);
      } catch {
        clearTimeout(wakeTimer);
        if (signal?.aborted) return;
        setLoadError(
          "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
        );
        setIsWaking(false);
        setLoading(false);
      }
    },
    [applyLoadedBills],
  );

  useEffect(() => {
    const controller = new AbortController();
    const wakeTimer = setTimeout(() => {
      if (!controller.signal.aborted) setIsWaking(true);
    }, 600);

    void (async () => {
      try {
        void pingHealthz(controller.signal);
        let res = await apiClient.GET("/api/v1/demo/bills", {
          signal: controller.signal,
        });

        if (!res.response.ok && !controller.signal.aborted) {
          setIsWaking(true);
          await new Promise((resolve) => setTimeout(resolve, 1200));
          if (controller.signal.aborted) {
            clearTimeout(wakeTimer);
            return;
          }
          res = await apiClient.GET("/api/v1/demo/bills", {
            signal: controller.signal,
          });
        }

        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;

        if (!res.response.ok || !res.data) {
          setLoadError(
            extractApiError(
              res.error,
              "Could not load the sample bills right now. Try again in a moment.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        applyLoadedBills(res.data);
      } catch {
        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;
        setLoadError(
          "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
        );
        setIsWaking(false);
        setLoading(false);
      }
    })();

    return () => {
      clearTimeout(wakeTimer);
      controller.abort();
      cancelPendingPreview();
    };
  }, [applyLoadedBills, cancelPendingPreview]);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setIsWaking(false);
    void loadBills();
  };

  const schedulePreview = useCallback(
    (nextDraft: SplitPreviewRequest) => {
      cancelPendingPreview();
      setIsPreviewing(true);
      setPreviewError(null);

      debounceRef.current = setTimeout(() => {
        const controller = new AbortController();
        previewAbortRef.current = controller;

        void (async () => {
          try {
            const { data, error, response } = await apiClient.POST(
              "/api/v1/split/preview",
              {
                body: nextDraft,
                signal: controller.signal,
              },
            );
            if (controller.signal.aborted) return;

            if (response.ok && data) {
              setSplit(data);
              setPreviewError(null);
              setPulseKey((k) => k + 1);
            } else {
              setPreviewError(
                extractApiError(error, "Could not update the totals right now."),
              );
            }
          } catch {
            if (controller.signal.aborted) return;
            setPreviewError(
              "Connection lost while updating totals. Tap any item to retry.",
            );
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

  const activeBill = bills.find((b) => b.slug === selectedSlug) ?? null;

  const handleSelectBill = (slug: string) => {
    const target = bills.find((b) => b.slug === slug);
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
    if (!activeBill) return;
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
    if (!draft) return;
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
    if (!draft) return;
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
    if (!draft || draft.paid_by_client_id === participantClientId) return;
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
      {/* Loading / inline cold-start shimmer (no navbar pill) */}
      {loading ? (
        <div className="shadow-card flex flex-col items-center justify-center gap-3 rounded-[22px] border border-border bg-card px-6 py-14 text-center">
          <div className="shimmer-bar h-3 w-44 rounded-full" />
          <p className="text-[15px] font-semibold text-foreground">
            {isWaking ? "Waking up the calculator…" : "Loading sample bills…"}
          </p>
          {isWaking ? (
            <p className="max-w-[36ch] text-[13px] text-muted-foreground">
              Free-tier servers nap when idle. Your receipt stays right here and
              opens in a few seconds.
            </p>
          ) : null}
          <div className="mt-2 flex w-full max-w-[340px] flex-col gap-2">
            <div className="shimmer-bar h-3 w-full rounded-full" />
            <div className="shimmer-bar h-3 w-4/5 rounded-full" />
          </div>
        </div>
      ) : null}

      {/* Error state */}
      {!loading && loadError ? (
        <div className="shadow-card rounded-[22px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-[var(--status-danger-fg)]">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold">
                Couldn&apos;t load sample bills
              </h2>
              <p className="mt-1 text-sm opacity-90">{loadError}</p>
              <Button
                type="button"
                onClick={handleRetry}
                className="mt-4 min-h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Interactive workspace */}
      {!loading && !loadError && activeBill && draft && split ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Sample bills"
              className="-mx-4 flex max-w-full gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0"
            >
              {bills.map((bill) => {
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
              className="mb-3 flex items-center gap-2 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--status-danger-fg)]"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>{previewError}</span>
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
        </>
      ) : null}
    </section>
  );
}
