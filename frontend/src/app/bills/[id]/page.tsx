"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { BillWorkspace } from "@/components/bill-workspace";
import { PROFILE_UPDATED_EVENT } from "@/components/profile-modal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type BillDetailResponse,
  type ProfileResponse,
} from "@/lib/api/client";
import { getSupabaseClient } from "@/lib/supabase/client";

import BillDetailLoading from "./loading";

function BillDetailContent() {
  const params = useParams<{ id: string }>();
  const billId = params?.id ?? "";
  const router = useRouter();

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [bill, setBill] = useState<BillDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isWaking, setIsWaking] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!billId) return;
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

        setProfile(meRes.data);
        window.dispatchEvent(
          new CustomEvent<ProfileResponse>(PROFILE_UPDATED_EVENT, {
            detail: meRes.data,
          }),
        );

        const billRes = await apiClient.GET("/api/v1/bills/{bill_id}", {
          params: { path: { bill_id: billId } },
          signal: controller.signal,
        });
        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;

        if (billRes.response.status === 404) {
          setNotFound(true);
          setIsWaking(false);
          setLoading(false);
          return;
        }

        if (!billRes.response.ok || !billRes.data) {
          setError(
            extractApiError(
              billRes.error,
              "Could not load this bill right now.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }

        setBill(billRes.data);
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

    const onProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<ProfileResponse>).detail;
      if (updated) {
        setProfile(updated);
      }
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);

    return () => {
      clearTimeout(wakeTimer);
      controller.abort();
      window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
    };
  }, [billId, router, reloadKey]);

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading bill"
        className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-5"
      >
        {isWaking ? (
          <div className="mb-4 flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
            <span>Waking up the calculator…</span>
          </div>
        ) : null}
        <div className="mb-4 flex items-center justify-between gap-3">
          <Skeleton className="h-10 w-24 rounded-full bg-neutral-200/70" />
          <Skeleton className="h-11 w-32 rounded-full bg-neutral-200/80" />
        </div>
        <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
          <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
            <Skeleton className="h-6 w-52 rounded-md bg-neutral-200/80" />
            <Skeleton className="mt-2 h-4 w-36 rounded-md bg-neutral-200/60" />
            <div className="mt-6 space-y-4">
              <Skeleton className="h-14 w-full rounded-xl bg-neutral-100" />
              <Skeleton className="h-14 w-full rounded-xl bg-neutral-100" />
            </div>
          </div>
          <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
            <Skeleton className="h-10 w-40 rounded-lg bg-neutral-200/80" />
            <Skeleton className="mt-4 h-11 w-full rounded-full bg-neutral-100" />
          </div>
        </div>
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

  if (error || !profile || !bill) {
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

  return <BillWorkspace key={bill.id} mode="edit" profile={profile} initialBill={bill} />;
}

export default function BillDetailPage() {
  return (
    <Suspense fallback={<BillDetailLoading />}>
      <BillDetailContent />
    </Suspense>
  );
}
