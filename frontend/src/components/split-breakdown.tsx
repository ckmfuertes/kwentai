"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";
import { Money } from "@/components/money";
import type { ParticipantSplit, SplitResult } from "@/lib/api/client";
import type { Currency } from "@/lib/money";
import {
  getParticipantColor,
  getParticipantInitials,
} from "@/lib/participant-colors";
import { formatChatSummary } from "@/lib/summary";
import { cn } from "cn";

interface SplitBreakdownProps {
  split: SplitResult;
  currency: Currency;
  title?: string;
  billDate?: string | null;
  paymentNote?: string | null;
  isUpdating?: boolean;
  pulseKey?: number;
  className?: string;
  renderParticipantAction?: (person: ParticipantSplit, index: number) => ReactNode;
  copyWarningMessage?: string | null;
}

function ParticipantCard({
  person,
  index,
  currency,
  pulseKey,
  action,
}: {
  person: ParticipantSplit;
  index: number;
  currency: Currency;
  pulseKey?: number;
  action?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const color = getParticipantColor(index);
  const drift = person.paid_drift_minor;
  const hasUnderpaid = drift !== null && drift > 0;
  const hasOverpaid = drift !== null && drift < 0;
  const hasItems = person.items.length > 0;

  return (
    <div
      key={pulseKey ? `${person.participant_id}-${pulseKey}` : undefined}
      className={cn(
        "shadow-card rounded-[20px] border border-border bg-card px-4 py-3.5",
        pulseKey && pulseKey > 0 && "animate-num-pop",
      )}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-[11px]">
          <span
            style={{
              backgroundColor: color.bg,
              borderColor: color.border,
              color: color.ink,
            }}
            className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-full border text-xs font-bold"
            aria-hidden="true"
          >
            {getParticipantInitials(person.name)}
          </span>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[14.5px] font-semibold text-foreground">
                {person.name}
              </span>
              {person.is_payer ? (
                <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                  Paid the bill
                </span>
              ) : person.is_paid ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-paid-fg)]">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Paid
                </span>
              ) : null}
              {hasUnderpaid ? (
                <span className="tabular-money inline-flex items-center rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-danger-fg)]">
                  Due{" "}
                  <Money
                    amountMinor={drift}
                    currency={currency}
                    variant="compact"
                    signed
                    className="ml-1 text-[var(--status-danger-fg)]"
                  />
                </span>
              ) : null}
              {hasOverpaid ? (
                <span className="tabular-money inline-flex items-center rounded-full border border-[var(--status-credit-border)] bg-[var(--status-credit-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-credit-fg)]">
                  Credit{" "}
                  <Money
                    amountMinor={drift}
                    currency={currency}
                    variant="compact"
                    signed
                    className="ml-1 text-[var(--status-credit-fg)]"
                  />
                </span>
              ) : null}
            </div>

            <p className="text-xs text-muted-foreground">
              {person.is_payer ? (
                <>
                  Own share{" "}
                  <Money
                    amountMinor={person.total_minor}
                    currency={currency}
                    variant="compact"
                    className="text-muted-foreground"
                  />
                </>
              ) : (
                <>
                  Items{" "}
                  <Money
                    amountMinor={person.item_subtotal_minor}
                    currency={currency}
                    variant="compact"
                    className="text-muted-foreground"
                  />
                  {person.adjustments_minor !== 0 ? (
                    <>
                      {" "}
                      ·{" "}
                      <Money
                        amountMinor={person.adjustments_minor}
                        currency={currency}
                        variant="compact"
                        signed
                        className="text-muted-foreground"
                      />
                    </>
                  ) : null}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <Money
            amountMinor={person.is_payer ? 0 : person.owes_minor}
            currency={currency}
            className={cn(
              "text-[15.5px] font-bold",
              person.is_payer
                ? "text-foreground"
                : person.owes_minor < 0
                  ? "text-[var(--status-credit-fg)]"
                  : "text-foreground",
            )}
          />
          <p className="text-[11.5px] text-muted-foreground">
            {person.is_payer
              ? "settled"
              : person.owes_minor < 0
                ? "credit"
                : "to pay"}
          </p>
        </div>
      </div>

      {hasItems || person.paid_amount_minor !== null || action ? (
        <div className="receipt-divider mt-2.5 space-y-2 pt-2">
          {drift !== null && drift !== 0 && person.paid_amount_minor !== null ? (
            <p className="tabular-money text-[11.5px] font-medium text-muted-foreground">
              Paid{" "}
              <Money
                amountMinor={person.paid_amount_minor}
                currency={currency}
                variant="compact"
                className="text-foreground"
              />{" "}
              · Now{" "}
              <Money
                amountMinor={person.total_minor}
                currency={currency}
                variant="compact"
                className="text-foreground"
              />{" "}
              ·{" "}
              <Money
                amountMinor={drift}
                currency={currency}
                variant="compact"
                signed
                className={
                  drift > 0
                    ? "font-semibold text-[var(--status-danger-fg)]"
                    : "font-semibold text-[var(--status-credit-fg)]"
                }
              />
            </p>
          ) : null}

          {action ? <div>{action}</div> : null}

          {hasItems ? (
            <>
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span>
                  {expanded ? "Hide" : "See"} {person.items.length}{" "}
                  {person.items.length === 1 ? "item" : "items"}
                </span>
                {expanded ? (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                )}
              </button>

              {expanded ? (
                <ul className="space-y-1.5 pb-0.5 text-[12.5px]">
                  {person.items.map((share, idx) => (
                    <li
                      key={`${share.item_id}-${idx}`}
                      className="flex items-baseline justify-between gap-2 text-muted-foreground"
                    >
                      <span className="min-w-0 truncate">
                        {share.name}
                        {share.weight > 1 ? ` (${share.weight}×)` : ""}
                      </span>
                      <Money
                        amountMinor={share.share_minor}
                        currency={currency}
                        variant="compact"
                        className="shrink-0 font-semibold text-foreground"
                      />
                    </li>
                  ))}
                  {person.adjustments_minor !== 0 ? (
                    <li className="flex items-baseline justify-between gap-2 text-muted-foreground">
                      <span>Charges / discounts</span>
                      <Money
                        amountMinor={person.adjustments_minor}
                        currency={currency}
                        variant="compact"
                        signed
                        className="shrink-0 font-semibold text-foreground"
                      />
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SplitBreakdown({
  split,
  currency,
  title = "Group Bill",
  billDate,
  paymentNote,
  isUpdating = false,
  pulseKey = 0,
  className,
  renderParticipantAction,
  copyWarningMessage,
}: SplitBreakdownProps) {
  const [showChatPreview, setShowChatPreview] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [confirmingCopy, setConfirmingCopy] = useState(false);

  const hasUnassigned =
    split.unassigned.total_minor !== 0 || split.unassigned.items.length > 0;
  const delta = split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;

  let statusText = "All matched";
  if (isUpdating) {
    statusText = "Updating…";
  } else if (hasUnassigned) {
    statusText = "Needs a name";
  } else if (hasDelta) {
    statusText = "Check total";
  }

  const chatText = formatChatSummary({
    title,
    billDate,
    currency,
    paymentNote,
    split,
  });

  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(chatText);
      setCopyState("copied");
      setConfirmingCopy(false);
    } catch {
      setCopyState("error");
    }
    setTimeout(() => setCopyState("idle"), 1800);
  };

  const handleCopy = () => {
    if (copyWarningMessage && !confirmingCopy) {
      setConfirmingCopy(true);
      return;
    }
    void doCopy();
  };

  return (
    <aside
      aria-label="Who owes what"
      className={cn(
        "flex flex-col gap-3 transition-opacity duration-150",
        isUpdating && "opacity-80",
        className,
      )}
    >
      {/* Solid Pine-Emerald Total Card */}
      <div className="shadow-hero rounded-[22px] bg-gradient-to-br from-[#0b4f44] to-[#12695b] p-[22px] text-white">
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[var(--ledger-hero-muted)]">
          <span>Bill total</span>
          <span className="inline-flex items-center rounded-full bg-white/14 px-2.5 py-[3px] text-xs font-semibold text-white">
            {statusText}
          </span>
        </div>

        <div
          key={pulseKey ? `total-${pulseKey}` : undefined}
          className={cn("mt-2", pulseKey > 0 && "animate-num-pop")}
        >
          <Money
            amountMinor={split.computed_total_minor}
            currency={currency}
            variant="hero"
            className="text-white"
          />
        </div>

        <p className="mt-1.5 text-[13px] text-[var(--ledger-hero-muted)]">
          Items{" "}
          <Money
            amountMinor={split.items_subtotal_minor}
            currency={currency}
            variant="compact"
            className="text-[var(--ledger-hero-muted)]"
          />
          {split.adjustments_total_minor !== 0 ? (
            <>
              {" "}
              · Extras{" "}
              <Money
                amountMinor={split.adjustments_total_minor}
                currency={currency}
                variant="compact"
                signed
                className="text-[var(--ledger-hero-muted)]"
              />
            </>
          ) : null}
        </p>

        {paymentNote ? (
          <div className="mt-3.5 flex items-center justify-between gap-2 rounded-[14px] bg-[var(--ledger-hero-sub)] px-3 py-2 text-[12.5px] text-white">
            <span className="text-[var(--ledger-hero-muted)]">Send to</span>
            <strong className="truncate font-semibold">{paymentNote}</strong>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => {
            setShowChatPreview((prev) => !prev);
            setCopyState("idle");
          }}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/24 bg-white/12 px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {showChatPreview ? "Hide chat summary" : "Preview chat summary"}
        </button>
      </div>

      {/* Inline Messenger / Viber chat summary preview */}
      {showChatPreview ? (
        <div className="shadow-card rounded-[22px] border border-border bg-card p-4">
          <p className="mb-2 text-[13px] font-semibold text-foreground">
            Ready for Messenger or Viber
          </p>
          <pre className="whitespace-pre-wrap rounded-[14px_14px_14px_4px] bg-muted px-3.5 py-3 font-sans text-[12.5px] leading-relaxed text-foreground">
            {chatText}
          </pre>
          {confirmingCopy && copyWarningMessage ? (
            <div className="mt-2.5 space-y-2 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
              <p>{copyWarningMessage}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void doCopy()}
                  className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Copy anyway
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingCopy(false)}
                  className="inline-flex min-h-9 flex-1 items-center justify-center rounded-full border border-[var(--status-warn-border)] bg-white px-3 text-xs font-semibold text-[var(--status-warn-fg)] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Keep editing
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleCopy}
              className="mt-2.5 inline-flex min-h-10 w-full items-center justify-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {copyState === "copied"
                ? "Copied!"
                : copyState === "error"
                  ? "Couldn't copy"
                  : "Copy to clipboard"}
            </button>
          )}
        </div>
      ) : null}

      {/* Unnamed items alert */}
      {hasUnassigned ? (
        <div className="rounded-[20px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3.5 text-[13px] text-[var(--status-warn-fg)]">
          <div className="flex items-baseline justify-between gap-2 font-bold">
            <span>Still needs a name</span>
            <Money
              amountMinor={split.unassigned.total_minor}
              currency={currency}
              variant="compact"
              className="font-bold text-[var(--status-warn-fg)]"
            />
          </div>
          {split.unassigned.items.length > 0 ? (
            <p className="mt-0.5 text-xs">
              {split.unassigned.items.map((item) => item.name).join(", ")}. Tap a
              friend to claim it.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Individual floating friend cards */}
      <div className="flex items-center justify-between px-1 pt-1 text-[13px] font-semibold text-foreground">
        <span>Who owes what</span>
        <span className="font-medium text-muted-foreground">
          {split.participants.length}{" "}
          {split.participants.length === 1 ? "person" : "people"}
        </span>
      </div>

      {split.participants.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-border bg-card p-5 text-center text-sm text-muted-foreground">
          No participants yet.
        </div>
      ) : (
        split.participants.map((person, index) => (
          <ParticipantCard
            key={person.participant_id}
            person={person}
            index={index}
            currency={currency}
            pulseKey={pulseKey}
            action={renderParticipantAction?.(person, index)}
          />
        ))
      )}
    </aside>
  );
}
