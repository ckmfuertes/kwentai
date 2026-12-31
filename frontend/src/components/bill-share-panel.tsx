"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Link2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

interface BillSharePanelProps {
  shareSlug: string;
  isPublic: boolean;
  isDirty: boolean;
  disabled?: boolean;
  sharingBusy: boolean;
  deleting: boolean;
  warningMessage: string | null;
  pendingShareConfirm: null | "enable" | "copy";
  onPendingShareConfirmChange: (next: null | "enable" | "copy") => void;
  onUpdateSharing: (body: {
    is_public?: boolean | null;
    rotate_slug?: boolean;
  }) => Promise<boolean>;
  onDeleteBill: () => Promise<void>;
  onCopyError: (message: string) => void;
}

export function BillSharePanel({
  shareSlug,
  isPublic,
  isDirty,
  disabled = false,
  sharingBusy,
  deleting,
  warningMessage,
  pendingShareConfirm,
  onPendingShareConfirmChange,
  onUpdateSharing,
  onDeleteBill,
  onCopyError,
}: BillSharePanelProps) {
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const controlsDisabled = isDirty || sharingBusy || disabled;

  const copyShareUrl = async () => {
    const shareUrl =
      typeof window === "undefined"
        ? `/s/${shareSlug}`
        : `${window.location.origin}/s/${shareSlug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      onPendingShareConfirmChange(null);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      onCopyError("Could not copy the share link.");
    }
  };

  return (
    <>
      <section className="shadow-card space-y-3 rounded-[22px] border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-foreground">
              Share link
            </h2>
          </div>
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              isPublic
                ? "border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-fg)]"
                : "border-border bg-muted text-muted-foreground",
            )}
          >
            {isPublic ? "Public" : "Private"}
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
                disabled={sharingBusy || disabled}
                onClick={() => {
                  if (pendingShareConfirm === "enable") {
                    void onUpdateSharing({ is_public: true });
                  } else {
                    void copyShareUrl();
                  }
                }}
                className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)] disabled:opacity-50"
              >
                Share anyway
              </button>
              <button
                type="button"
                onClick={() => onPendingShareConfirmChange(null)}
                className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full border border-[var(--status-warn-border)] bg-white px-3 text-xs font-semibold text-[var(--status-warn-fg)] hover:bg-muted"
              >
                Keep editing
              </button>
            </div>
          </div>
        ) : null}

        {isPublic ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-1 rounded-[12px] border border-border bg-background py-1.5 pl-3 pr-1.5 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate font-mono">
                /s/{shareSlug}
              </span>
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={() => setConfirmRotate((prev) => !prev)}
                title="Rotate link"
                aria-label="Rotate share link"
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
              </button>
              <Link
                href={`/s/${shareSlug}`}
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
                    disabled={controlsDisabled}
                    onClick={() => {
                      void onUpdateSharing({ rotate_slug: true }).then((ok) => {
                        if (ok) setConfirmRotate(false);
                      });
                    }}
                    className="rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground disabled:opacity-50"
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
                disabled={controlsDisabled}
                onClick={() => {
                  if (warningMessage) {
                    onPendingShareConfirmChange("copy");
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
                disabled={controlsDisabled}
                onClick={() => void onUpdateSharing({ is_public: false })}
                className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                Turn off
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Create a read-only link so friends can check what they owe without
              logging in.
            </p>
            <Button
              type="button"
              disabled={controlsDisabled}
              onClick={() => {
                if (warningMessage) {
                  onPendingShareConfirmChange("enable");
                } else {
                  void onUpdateSharing({ is_public: true });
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

      {confirmDelete ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger-fg)]">
          <span className="font-semibold">Delete this bill?</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={deleting || disabled}
              onClick={() => void onDeleteBill()}
              className="rounded-full bg-[var(--destructive)] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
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
            disabled={disabled}
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] disabled:opacity-50"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>Delete bill</span>
          </button>
        </div>
      )}
    </>
  );
}
