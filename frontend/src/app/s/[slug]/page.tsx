"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, AlertTriangle, RefreshCw } from "lucide-react";
import { Money } from "@/components/money";
import { SplitBreakdown } from "@/components/split-breakdown";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type PublicBillResponse,
} from "@/lib/api/client";
import { cleanDisplayTitle } from "@/lib/participant-colors";

function formatPublicDate(isoDate: string): string {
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

import SharedBillLoading from "./loading";

function SharedBillContent() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? "";

  const [bill, setBill] = useState<PublicBillResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    const wakeTimer = setTimeout(() => {
      if (!controller.signal.aborted) setIsWaking(true);
    }, 650);

    void (async () => {
      try {
        void pingHealthz(controller.signal);
        let res = await apiClient.GET("/api/v1/share/{slug}", {
          params: { path: { slug } },
          signal: controller.signal,
        });

        if (
          !res.response.ok &&
          res.response.status !== 404 &&
          !controller.signal.aborted
        ) {
          setIsWaking(true);
          await new Promise((resolve) => setTimeout(resolve, 1200));
          if (controller.signal.aborted) {
            clearTimeout(wakeTimer);
            return;
          }
          res = await apiClient.GET("/api/v1/share/{slug}", {
            params: { path: { slug } },
            signal: controller.signal,
          });
        }

        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;

        if (res.response.status === 404) {
          setNotFound(true);
          setIsWaking(false);
          setLoading(false);
          return;
        }

        if (!res.response.ok || !res.data) {
          setError(
            extractApiError(
              res.error,
              "Could not load this shared bill right now.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        setBill(res.data);
        setNotFound(false);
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
  }, [slug, reloadKey]);

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading shared bill"
        className="mx-auto w-full max-w-[540px] px-4 py-8 sm:px-5"
      >
        {isWaking ? (
          <div className="mb-4 flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
            <span>Waking up the calculator…</span>
          </div>
        ) : null}
        <div className="mb-5 space-y-2">
          <Skeleton className="h-7 w-56 rounded-lg bg-neutral-200/80" />
          <Skeleton className="h-4 w-40 rounded-md bg-neutral-200/60" />
        </div>
        <div className="space-y-3">
          <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
            <Skeleton className="h-4 w-20 rounded-md bg-neutral-200/70" />
            <Skeleton className="mt-3 h-10 w-44 rounded-lg bg-neutral-200/80" />
            <Skeleton className="mt-4 h-11 w-full rounded-full bg-neutral-100" />
          </div>
          {[1, 2].map((row) => (
            <div
              key={row}
              className="shadow-card rounded-[20px] border border-neutral-200/80 bg-white p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-full bg-neutral-200/70" />
                  <Skeleton className="h-4 w-28 rounded-md bg-neutral-200/80" />
                </div>
                <Skeleton className="h-5 w-20 rounded-md bg-neutral-200/80" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-[520px] px-4 py-14 text-center sm:px-5">
        <div className="shadow-card rounded-[22px] border border-border bg-card p-8">
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-foreground">
            Link unavailable
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            This shared bill may have been turned off or moved to a new link.
            Ask the person who paid for an updated link.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Go to KwentAI
          </Link>
        </div>
      </div>
    );
  }

  if (error || !bill) {
    return (
      <div className="mx-auto w-full max-w-[540px] px-4 py-12 sm:px-5">
        <div
          role="alert"
          className="rounded-[20px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-[var(--status-danger-fg)]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold">
                Couldn&apos;t load shared bill
              </h1>
              <p className="mt-1 text-sm opacity-90">
                {error ?? "Please try again."}
              </p>
              <Button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError(null);
                  setIsWaking(false);
                  setReloadKey((k) => k + 1);
                }}
                className="mt-4 min-h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const delta = bill.split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;

  return (
    <div className="mx-auto w-full max-w-[560px] px-4 py-8 pb-16 sm:px-5">
      <div className="mb-5">
        <h1 className="text-[26px] font-bold tracking-[-0.025em] text-foreground">
          {cleanDisplayTitle(bill.title)}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatPublicDate(bill.bill_date)} · {bill.currency}
          {bill.payer_name ? ` · Paid by ${bill.payer_name}` : ""}
        </p>

        {hasDelta ? (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-warn-fg)]"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Receipt total is off by{" "}
              <Money
                amountMinor={delta}
                currency={bill.currency}
                variant="compact"
                signed
                className="font-semibold text-[var(--status-warn-fg)]"
              />
              . Amounts below reflect the itemized split.
            </span>
          </div>
        ) : null}

        {bill.split.included_tax_minor !== null ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Incl. VAT (info):{" "}
            <Money
              amountMinor={bill.split.included_tax_minor}
              currency={bill.currency}
              variant="compact"
              className="text-muted-foreground"
            />
          </p>
        ) : null}
      </div>

      <SplitBreakdown
        split={bill.split}
        currency={bill.currency}
        title={bill.title}
        billDate={bill.bill_date}
        paymentNote={bill.payment_note}
      />

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Read-only summary shared via{" "}
        <Link
          href="/#live-demo"
          className="font-semibold text-primary underline underline-offset-3 hover:opacity-85"
        >
          KwentAI
        </Link>
        . Updates automatically if the bill changes.
      </p>
    </div>
  );
}

export default function SharedBillPage() {
  return (
    <Suspense fallback={<SharedBillLoading />}>
      <SharedBillContent />
    </Suspense>
  );
}
