"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { BillWorkspace } from "@/components/bill-workspace";
import { Button } from "@/components/ui/button";
import {
  apiClient,
  extractApiError,
  type BillDetailResponse,
} from "@/lib/api/client";
import { useActiveProfile } from "@/lib/use-active-profile";
import BillDetailLoading from "./loading";

function BillDetailContent() {
  const params = useParams<{ id: string }>();
  const billId = params?.id ?? "";

  const {
    profile,
    sessionReady,
    loading: profileLoading,
    isWaking,
    error: profileError,
    retry: retryProfile,
  } = useActiveProfile();

  const [bill, setBill] = useState<BillDetailResponse | null>(null);
  const [billLoading, setBillLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!billId || !sessionReady) return;
    const controller = new AbortController();

    void (async () => {
      try {
        const { data, error: apiError, response } = await apiClient.GET(
          "/api/v1/bills/{bill_id}",
          {
            params: { path: { bill_id: billId } },
            signal: controller.signal,
          },
        );
        if (controller.signal.aborted) return;

        if (response.status === 401 || response.status === 403) {
          return;
        }
        if (response.status === 404 || response.status === 422) {
          setNotFound(true);
          setBillLoading(false);
          return;
        }

        if (!response.ok || !data) {
          setError(
            extractApiError(apiError, "Could not load this bill right now."),
          );
          setBillLoading(false);
          return;
        }

        setBill(data);
        setNotFound(false);
        setError(null);
        setBillLoading(false);
      } catch {
        if (controller.signal.aborted) return;
        setError(
          "Could not reach KwentAI right now. If the server is waking up, wait a moment and retry.",
        );
        setBillLoading(false);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [billId, sessionReady, reloadKey]);

  const loading = profileLoading || (!profileError && billLoading);
  const activeError = profileError ?? error;

  if (loading) {
    return (
      <div>
        {isWaking ? (
          <div className="mx-auto w-full max-w-[1120px] px-4 pt-6 sm:px-5">
            <div className="flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
              <span>Waking up the calculator…</span>
            </div>
          </div>
        ) : null}
        <BillDetailLoading />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-[540px] px-4 py-14 text-center sm:px-5">
        <div className="shadow-card rounded-[22px] border border-border bg-card p-8">
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-foreground">
            Bill not found
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This bill may have been deleted or belongs to a different account.
          </p>
          <Link
            href="/bills"
            className="mt-6 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to my bills</span>
          </Link>
        </div>
      </div>
    );
  }

  if (activeError || !profile || !bill) {
    return (
      <div className="mx-auto w-full max-w-[600px] px-4 py-12 sm:px-5">
        <div
          role="alert"
          className="rounded-[20px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-6 text-[var(--status-danger-fg)]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <h1 className="text-base font-semibold">
                Couldn&apos;t load this bill
              </h1>
              <p className="mt-1 text-sm opacity-90">
                {activeError ?? "Please try again."}
              </p>
              <Button
                type="button"
                onClick={() => {
                  if (profileError) {
                    retryProfile();
                  } else {
                    setBillLoading(true);
                    setError(null);
                    setReloadKey((k) => k + 1);
                  }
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

  return (
    <BillWorkspace
      key={bill.id}
      mode="edit"
      profile={profile}
      initialBill={bill}
    />
  );
}

export default function BillDetailPage() {
  return (
    <Suspense fallback={<BillDetailLoading />}>
      <BillDetailContent />
    </Suspense>
  );
}
