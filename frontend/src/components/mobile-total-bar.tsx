"use client";

import { useState, type ReactNode } from "react";
import { ChevronUp } from "lucide-react";
import { Money } from "@/components/money";
import { SplitBreakdown } from "@/components/split-breakdown";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { ParticipantSplit, SplitResult } from "@/lib/api/client";
import type { Currency } from "@/lib/money";
import { cn } from "cn";

interface MobileTotalBarProps {
  split: SplitResult;
  currency: Currency;
  title?: string;
  billDate?: string | null;
  paymentNote?: string | null;
  isUpdating?: boolean;
  renderParticipantAction?: (person: ParticipantSplit, index: number) => ReactNode;
  copyWarningMessage?: string | null;
}

/**
 * Sticky bottom total bar + slide-up sheet reserved for authenticated Slice 8
 * bill workspace routes (not rendered on the / landing page).
 */
export function MobileTotalBar({
  split,
  currency,
  title,
  billDate,
  paymentNote,
  isUpdating = false,
  renderParticipantAction,
  copyWarningMessage,
}: MobileTotalBarProps) {
  const [open, setOpen] = useState(false);

  const delta = split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;
  const hasUnassigned =
    split.unassigned.total_minor !== 0 || split.unassigned.items.length > 0;

  let statusLabel = "All matched";
  let statusTone =
    "border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-fg)]";

  if (hasUnassigned) {
    statusLabel = "Needs a name";
    statusTone =
      "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]";
  } else if (hasDelta) {
    statusLabel = "Check total";
    statusTone =
      "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]";
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Money
              amountMinor={split.computed_total_minor}
              currency={currency}
              className="text-lg text-foreground"
            />
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
                statusTone,
              )}
            >
              {isUpdating ? "Updating…" : statusLabel}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {split.participants.length}{" "}
            {split.participants.length === 1 ? "person" : "people"} · tap to see
            totals
          </p>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <button
                type="button"
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              />
            }
          >
            <span>View split</span>
            <ChevronUp className="size-4" aria-hidden="true" />
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] rounded-t-3xl border-t border-border bg-background p-0"
          >
            <SheetHeader className="border-b border-border bg-card px-5 py-4 pr-12 text-left">
              <SheetTitle className="text-base font-bold text-foreground">
                Who owes what
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Live breakdown from KwentAI.
              </SheetDescription>
            </SheetHeader>
            <div className="overflow-y-auto p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <SplitBreakdown
                split={split}
                currency={currency}
                title={title}
                billDate={billDate}
                paymentNote={paymentNote}
                isUpdating={isUpdating}
                renderParticipantAction={renderParticipantAction}
                copyWarningMessage={copyWarningMessage}
              />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
