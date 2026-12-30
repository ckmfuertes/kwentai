"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Link2,
  Plus,
  ReceiptText,
  RefreshCw,
} from "lucide-react";
import { Money } from "@/components/money";
import { PROFILE_UPDATED_EVENT } from "@/components/profile-modal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type BillSummaryResponse,
  type ProfileResponse,
} from "@/lib/api/client";
import { cleanDisplayTitle } from "@/lib/participant-colors";
import { getSupabaseClient } from "@/lib/supabase/client";

function formatListDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const parsed = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])),
  );
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export default function BillsPage() {
  const router = useRouter();
  const [bills, setBills] = useState<BillSummaryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const supabase = getSupabaseClient();

    if (!supabase) {
      router.replace("/login");
      return;
    }

    const wakeTimer = setTimeout(() => {
      if (!controller.signal.aborted) setIsWaking(true);
    }, 650);

    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (controller.signal.aborted) return;
        if (!sessionData.session) {
          clearTimeout(wakeTimer);
          router.replace("/login");
          return;
        }

        void pingHealthz(controller.signal);

        const meRes = await apiClient.GET("/api/v1/me", {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (meRes.response.status === 401 || meRes.response.status === 404) {
          clearTimeout(wakeTimer);
          router.replace("/login");
          return;
        }

        if (!meRes.response.ok || !meRes.data) {
          clearTimeout(wakeTimer);
          setError(
            extractApiError(
              meRes.error,
              "Could not verify your account right now.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        if (meRes.data.status !== "active") {
          clearTimeout(wakeTimer);
          router.replace("/login");
          return;
        }

        window.dispatchEvent(
          new CustomEvent<ProfileResponse>(PROFILE_UPDATED_EVENT, {
            detail: meRes.data,
          }),
        );

        const billsRes = await apiClient.GET("/api/v1/bills", {
          signal: controller.signal,
        });
        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;

        if (!billsRes.response.ok || !billsRes.data) {
          setError(
            extractApiError(
              billsRes.error,
              "Could not load your bills right now.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        setBills(billsRes.data);
        setError(null);
        setIsWaking(false);
        setLoading(false);
      } catch {
        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;
        setError(
          "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
        );
        setIsWaking(false);
        setLoading(false);
      }
    })();

    return () => {
      clearTimeout(wakeTimer);
      controller.abort();
    };
  }, [router, reloadKey]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    setIsWaking(false);
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 py-8 pb-16 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-foreground">
            My bills
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tap a bill to update splits or track payments.
          </p>
        </div>

        <Link
          href="/bills/new"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_22px_-12px_rgba(0,0,0,0.3)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>New bill</span>
        </Link>
      </div>

      {loading ? (
        <div className="mt-6 space-y-3" role="status" aria-label="Loading bills">
          {isWaking ? (
            <div className="flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
              <span>Waking up the calculator…</span>
            </div>
          ) : null}
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="shadow-card rounded-[20px] border border-neutral-200/80 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-48 rounded-md bg-neutral-200/80" />
                  <Skeleton className="h-3.5 w-36 rounded-md bg-neutral-200/60" />
                </div>
                <Skeleton className="h-6 w-24 rounded-md bg-neutral-200/80" />
              </div>
              <div className="mt-3 flex gap-2">
                <Skeleton className="h-6 w-20 rounded-full bg-neutral-100" />
                <Skeleton className="h-6 w-24 rounded-full bg-neutral-100" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {!loading && error ? (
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
              <p className="mt-1 text-sm opacity-90">{error}</p>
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

      {!loading && !error && bills.length === 0 ? (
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

      {!loading && !error && bills.length > 0 ? (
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
                        {formatListDate(bill.bill_date)} ·{" "}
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
      ) : null}
    </div>
  );
}
