"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, RefreshCw } from "lucide-react";
import { BillWorkspace } from "@/components/bill-workspace";
import {
  PROFILE_UPDATED_EVENT,
} from "@/components/profile-modal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  apiClient,
  extractApiError,
  pingHealthz,
  type ProfileResponse,
} from "@/lib/api/client";
import { getSupabaseClient } from "@/lib/supabase/client";

export default function NewBillPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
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

        const { data, error: apiError, response } = await apiClient.GET(
          "/api/v1/me",
          { signal: controller.signal },
        );
        clearTimeout(wakeTimer);
        if (controller.signal.aborted) return;

        if (response.status === 401 || response.status === 404) {
          router.replace("/login");
          return;
        }
        if (!response.ok || !data) {
          setError(
            extractApiError(
              apiError,
              "Could not verify your account right now.",
            ),
          );
          setIsWaking(false);
          setLoading(false);
          return;
        }
        if (data.status !== "active") {
          router.replace("/login");
          return;
        }

        setProfile(data);
        window.dispatchEvent(
          new CustomEvent<ProfileResponse>(PROFILE_UPDATED_EVENT, {
            detail: data,
          }),
        );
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
  }, [router, reloadKey]);

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading new bill"
        className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-5"
      >
        {isWaking ? (
          <div className="mb-4 flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
            <span>Waking up the calculator…</span>
          </div>
        ) : null}
        <Skeleton className="mb-5 h-9 w-24 rounded-full bg-neutral-200/70" />
        <div className="shadow-card flex flex-col items-center rounded-[22px] border border-neutral-200/80 bg-white px-6 py-12">
          <Skeleton className="size-14 rounded-full bg-neutral-200/80" />
          <Skeleton className="mt-4 h-7 w-44 rounded-lg bg-neutral-200/80" />
          <Skeleton className="mt-2 h-4 w-72 max-w-full rounded-md bg-neutral-200/60" />
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Skeleton className="h-12 w-48 rounded-full bg-neutral-200/80" />
            <Skeleton className="h-12 w-36 rounded-full bg-neutral-100" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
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
                Couldn&apos;t open new bill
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

  return <BillWorkspace mode="new" profile={profile} />;
}
