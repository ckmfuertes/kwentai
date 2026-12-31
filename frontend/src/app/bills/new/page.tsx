"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { BillWorkspace } from "@/components/bill-workspace";
import { Button } from "@/components/ui/button";
import { useActiveProfile } from "@/lib/use-active-profile";
import NewBillLoading from "./loading";

export default function NewBillPage() {
  const { profile, loading, isWaking, error, retry } = useActiveProfile();

  if (loading) {
    return (
      <div>
        {isWaking ? (
          <div className="mx-auto w-full max-w-[720px] px-4 pt-6 sm:px-5">
            <div className="flex items-center gap-3 rounded-[16px] border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <div className="shimmer-bar h-2.5 w-20 shrink-0 rounded-full" />
              <span>Waking up the calculator…</span>
            </div>
          </div>
        ) : null}
        <NewBillLoading />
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
                onClick={retry}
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
