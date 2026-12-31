"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Link2,
  Plus,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import {
  apiClient,
  extractApiError,
  type BillSummaryResponse,
} from "@/lib/api/client";
import { formatBillDate } from "@/lib/format";
import { cleanDisplayTitle } from "@/lib/participant-colors";
import { useActiveProfile } from "@/lib/use-active-profile";
import BillsLoading from "./loading";

const PAGE_SIZE = 20;

export default function BillsPage() {
  const {
    sessionReady,
    loading: profileLoading,
    isWaking,
    error: profileError,
    retry: retryProfile,
  } = useActiveProfile();

  const [bills, setBills] = useState<BillSummaryResponse[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const fetchingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const offsetRef = useRef(0);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const fetchNextPage = useCallback(async (offset: number) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingMore(true);
    setLoadMoreError(null);

    try {
      const { data, error: apiError, response } = await apiClient.GET(
        "/api/v1/bills",
        {
          params: { query: { limit: PAGE_SIZE, offset } },
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;

      if (!response.ok || !data) {
        setLoadMoreError(
          extractApiError(apiError, "Could not load your bills right now."),
        );
        return;
      }

      setBills((prev) => {
        const seen = new Set(prev.map((b) => b.id));
        const merged = [...prev];
        for (const item of data.items) {
          if (!seen.has(item.id)) {
            merged.push(item);
          }
        }
        offsetRef.current = merged.length;
        return merged;
      });
      setHasMore(data.has_more);
    } catch {
      if (controller.signal.aborted) return;
      setLoadMoreError(
        "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
      );
    } finally {
      if (!controller.signal.aborted) {
        fetchingRef.current = false;
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!sessionReady) return;
    const controller = new AbortController();
    fetchingRef.current = true;
    offsetRef.current = 0;

    void (async () => {
      try {
        const { data, error: apiError, response } = await apiClient.GET(
          "/api/v1/bills",
          {
            params: { query: { limit: PAGE_SIZE, offset: 0 } },
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          return;
        }
        if (!response.ok || !data) {
          setError(
            extractApiError(apiError, "Could not load your bills right now."),
          );
          setInitialLoaded(true);
          return;
        }

        setBills(data.items);
        offsetRef.current = data.items.length;
        setHasMore(data.has_more);
        setError(null);
        setInitialLoaded(true);
      } catch {
        if (controller.signal.aborted) return;
        setError(
          "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
        );
        setInitialLoaded(true);
      } finally {
        if (!controller.signal.aborted) {
          fetchingRef.current = false;
        }
      }
    })();

    return () => {
      controller.abort();
      fetchingRef.current = false;
    };
  }, [sessionReady, reloadKey]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loadingMore || loadMoreError || !initialLoaded) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchNextPage(offsetRef.current);
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, loadMoreError, initialLoaded, bills.length, fetchNextPage]);

  const loading = profileLoading || (!profileError && !initialLoaded);
  const activeError = profileError ?? error;

  const handleRetry = () => {
    if (profileError) {
      retryProfile();
      return;
    }
    setInitialLoaded(false);
    setError(null);
    fetchingRef.current = false;
    setReloadKey((k) => k + 1);
  };

  if (loading) {
    return (
      <div>
        {isWaking ? (
          <div className="mx-auto w-full max-w-[920px] px-4 pt-6 sm:px-5">
            <div className="flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
              <span>Waking up the calculator…</span>
            </div>
          </div>
        ) : null}
        <BillsLoading />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 py-8 pb-16 sm:px-5">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-foreground">
            My bills
          </h1>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Tap a bill to update splits or track payments.
          </p>
        </div>

        <Link
          href="/bills/new"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_22px_-12px_rgba(0,0,0,0.3)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>New bill</span>
        </Link>
      </div>

      {activeError ? (
        <div
          role="alert"
          className="mt-6 rounded-[20px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-[var(--status-danger-fg)]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold">
                Couldn&apos;t load your bills
              </h2>
              <p className="mt-1 text-sm opacity-90">{activeError}</p>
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

      {!activeError && bills.length === 0 ? (
        <div className="shadow-card mt-6 flex flex-col items-center rounded-[22px] border border-dashed border-border bg-card px-6 py-14 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <ReceiptText className="size-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold tracking-[-0.02em] text-foreground">
            No bills yet
          </h2>
          <p className="mt-1.5 max-w-[38ch] text-sm leading-relaxed text-muted-foreground">
            Snap your first receipt or add items by hand to calculate everyone&apos;s
            exact share.
          </p>
          <Link
            href="/bills/new"
            className="mt-6 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Create first bill</span>
          </Link>
        </div>
      ) : null}

      {!activeError && bills.length > 0 ? (
        <>
          <ul className="mt-6 space-y-3">
            {bills.map((bill) => {
              const hasUnassigned = bill.unassigned_total_minor !== 0;
              const hasDelta =
                bill.reconciliation_delta_minor !== null &&
                bill.reconciliation_delta_minor !== 0;
              const totalToSettle = bill.paid_count + bill.unpaid_count;
              const allSettled = totalToSettle > 0 && bill.unpaid_count === 0;

              return (
                <li key={bill.id}>
                  <Link
                    href={`/bills/${bill.id}`}
                    className="shadow-card block rounded-[20px] border border-border bg-card p-5 transition-colors hover:border-[rgba(11,79,68,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-[17px] font-bold tracking-[-0.015em] text-foreground">
                          {cleanDisplayTitle(bill.title)}
                        </h2>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                          {formatBillDate(bill.bill_date)} ·{" "}
                          {bill.participant_count}{" "}
                          {bill.participant_count === 1 ? "person" : "people"}
                        </p>
                      </div>

                      <Money
                        amountMinor={bill.computed_total_minor}
                        currency={bill.currency}
                        className="shrink-0 text-[18px] font-bold text-foreground"
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {totalToSettle > 0 ? (
                        <span
                          className={
                            allSettled
                              ? "inline-flex items-center rounded-full border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-paid-fg)]"
                              : "inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"
                          }
                        >
                          {bill.paid_count}/{totalToSettle} paid
                        </span>
                      ) : null}

                      {bill.is_public ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-payer-border)] bg-[var(--status-payer-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-payer-fg)]">
                          <Link2 className="size-3" aria-hidden="true" />
                          Shared
                        </span>
                      ) : null}

                      {hasUnassigned ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warn-fg)]">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Needs a name
                        </span>
                      ) : null}

                      {hasDelta ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warn-fg)]">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Check total
                        </span>
                      ) : null}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          {hasMore ? (
            <div ref={sentinelRef} className="mt-5 flex justify-center">
              {loadingMore ? (
                <div
                  role="status"
                  aria-label="Loading older bills"
                  className="inline-flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-muted-foreground"
                >
                  <div className="shimmer-bar h-2 w-14 rounded-full" />
                  <span>Loading older bills…</span>
                </div>
              ) : loadMoreError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-center gap-2.5 rounded-[16px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger-fg)]"
                >
                  <span>{loadMoreError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchNextPage(offsetRef.current)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-full bg-primary px-3 font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                  >
                    <RefreshCw className="size-3" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : (
                <div className="h-4 w-full" aria-hidden="true" />
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
