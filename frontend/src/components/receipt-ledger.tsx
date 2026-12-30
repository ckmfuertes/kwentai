"use client";

import type { CSSProperties, ReactNode } from "react";
import { AlertTriangle, Minus, Plus, X } from "lucide-react";
import { Money } from "@/components/money";
import type { SplitPreviewRequest, SplitResult } from "@/lib/api/client";
import type { Currency } from "@/lib/money";
import {
  cleanDisplayTitle,
  getParticipantColor,
  getParticipantInitials,
} from "@/lib/participant-colors";
import { cn } from "cn";

interface ReceiptLedgerProps {
  title: string;
  billDate: string;
  currency: Currency;
  draft: SplitPreviewRequest;
  split: SplitResult;
  readOnly?: boolean;
  showHint?: boolean;
  onDismissHint?: () => void;
  onToggleAllocation?: (itemIndex: number, participantClientId: string) => void;
  onChangeWeight?: (
    itemIndex: number,
    participantClientId: string,
    nextWeight: number,
  ) => void;
  onChangePayer?: (participantClientId: string) => void;
  headerAction?: ReactNode;
}

function formatBillDate(isoDate: string): string {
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

export function ReceiptLedger({
  title,
  billDate,
  currency,
  draft,
  split,
  readOnly = false,
  showHint = false,
  onDismissHint,
  onToggleAllocation,
  onChangeWeight,
  onChangePayer,
  headerAction,
}: ReceiptLedgerProps) {
  const participants = draft.participants ?? [];
  const items = draft.items ?? [];
  const adjustments = draft.adjustments ?? [];
  const delta = split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;

  return (
    <div className="receipt-drop-shadow relative">
      <section
        aria-label="Receipt items and assignments"
        className="overflow-hidden rounded-t-[22px] border border-b-0 border-border bg-card"
      >
        {/* Decluttered receipt header */}
        <div className="flex flex-col gap-3 px-4 pb-4 pt-5 sm:px-[22px]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-[20px] font-bold leading-snug tracking-[-0.02em] text-foreground">
                {cleanDisplayTitle(title)}
              </h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                {formatBillDate(billDate)} · {currency}
              </p>
            </div>
            {headerAction ? <div className="shrink-0">{headerAction}</div> : null}
          </div>

          {!readOnly && onChangePayer && participants.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-0.5 text-[12.5px] font-medium text-muted-foreground">
                Paid by:
              </span>
              {participants.map((p) => {
                const isPayer = draft.paid_by_client_id === p.client_id;
                return (
                  <button
                    key={p.client_id}
                    type="button"
                    onClick={() => onChangePayer(p.client_id)}
                    aria-pressed={isPayer}
                    className={cn(
                      "inline-flex min-h-8 items-center rounded-full border px-3 text-[12.5px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                      isPayer
                        ? "border-foreground bg-foreground text-white"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* First-tap hint (dismisses automatically on first interaction) */}
          {showHint && !readOnly ? (
            <div className="flex items-center justify-between gap-2.5 rounded-[14px] bg-accent px-3.5 py-2.5 text-[13px] font-medium text-accent-foreground">
              <span>Tap any name below an item to split it. Totals update live.</span>
              {onDismissHint ? (
                <button
                  type="button"
                  onClick={onDismissHint}
                  aria-label="Dismiss tip"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-accent-foreground/75 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Non-blocking mismatch warning */}
          {hasDelta ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-[13px] leading-snug text-[var(--status-warn-fg)]"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <strong className="block font-semibold">
                  Receipt total is off by{" "}
                  <Money
                    amountMinor={delta}
                    currency={currency}
                    variant="compact"
                    signed
                    className="text-[var(--status-warn-fg)]"
                  />
                </strong>
                <span className="mt-0.5 block opacity-90">
                  Printed{" "}
                  {split.printed_total_minor !== null ? (
                    <Money
                      amountMinor={split.printed_total_minor}
                      currency={currency}
                      variant="compact"
                      className="text-[var(--status-warn-fg)]"
                    />
                  ) : (
                    "none"
                  )}{" "}
                  vs{" "}
                  <Money
                    amountMinor={split.computed_total_minor}
                    currency={currency}
                    variant="compact"
                    className="text-[var(--status-warn-fg)]"
                  />{" "}
                  from the items below. You can still review and share.
                </span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Itemized ledger rows */}
        <div className="px-4 sm:px-[22px]">
          {items.length === 0 ? (
            <div className="receipt-divider py-8 text-center text-sm text-muted-foreground">
              No items on this receipt yet.
            </div>
          ) : (
            <ul className="divide-y divide-dashed divide-[var(--receipt-rule)] border-t border-dashed border-[var(--receipt-rule)]">
              {items.map((item, itemIndex) => {
                const allocations = item.allocations ?? [];
                const allocMap = new Map(
                  allocations.map((a) => [a.participant_client_id, a.weight ?? 1]),
                );
                const totalWeight = allocations.reduce(
                  (acc, a) => acc + (a.weight ?? 1),
                  0,
                );
                const qty = item.quantity ?? 1;
                const needsName = allocations.length === 0;
                const qtyMismatch = qty > 1 && totalWeight !== qty;

                return (
                  <li key={`${item.name}-${itemIndex}`} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                          <span className="tabular-money inline-flex items-center rounded-md bg-muted px-[7px] py-0.5 text-xs font-bold text-foreground">
                            {qty}×
                          </span>
                          <span className="text-[15px] font-semibold leading-snug text-foreground">
                            {item.name}
                          </span>
                        </div>

                        {needsName || qtyMismatch ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {needsName ? (
                              <span className="inline-flex items-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warn-fg)]">
                                Still needs a name
                              </span>
                            ) : null}
                            {qtyMismatch ? (
                              <span className="tabular-money inline-flex items-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-warn-fg)]">
                                {totalWeight} of {qty} assigned
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      <Money
                        amountMinor={item.line_total_minor}
                        currency={currency}
                        className="shrink-0 pt-0.5 text-[15px] font-bold text-foreground"
                      />
                    </div>

                    {/* Distinct color-coded friend chips */}
                    {participants.length > 0 ? (
                      <div className="mt-3 flex flex-wrap items-center gap-[7px]">
                        {participants.map((p, pIndex) => {
                          const weight = allocMap.get(p.client_id);
                          const active = weight !== undefined;
                          const color = getParticipantColor(pIndex);
                          const avatarInitials = getParticipantInitials(p.name);
                          const showStepper =
                            !readOnly && active && (qty > 1 || (weight ?? 1) > 1);

                          const chipStyle = active
                            ? ({
                                backgroundColor: color.bg,
                                borderColor: color.border,
                                color: color.ink,
                              } as CSSProperties)
                            : undefined;

                          if (showStepper && onChangeWeight) {
                            return (
                              <div
                                key={p.client_id}
                                style={chipStyle}
                                className="inline-flex min-h-[38px] items-center overflow-hidden rounded-full border-[1.5px] transition-colors"
                              >
                                <button
                                  type="button"
                                  aria-pressed={true}
                                  onClick={() =>
                                    onToggleAllocation?.(itemIndex, p.client_id)
                                  }
                                  className="inline-flex min-h-[36px] items-center gap-1.5 pl-1.5 pr-2 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-primary"
                                >
                                  <span
                                    style={{ backgroundColor: color.solid }}
                                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                                    aria-hidden="true"
                                  >
                                    {avatarInitials}
                                  </span>
                                  <span>{p.name}</span>
                                </button>
                                <div
                                  style={{ borderColor: color.border }}
                                  className="flex items-center border-l px-1"
                                >
                                  <button
                                    type="button"
                                    aria-label={`Remove one share for ${p.name} on ${item.name}`}
                                    onClick={() =>
                                      onChangeWeight(
                                        itemIndex,
                                        p.client_id,
                                        Math.max(0, (weight ?? 1) - 1),
                                      )
                                    }
                                    className="inline-flex size-7 items-center justify-center rounded-full transition-colors hover:bg-black/8 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
                                  >
                                    <Minus className="size-3.5" />
                                  </button>
                                  <span className="tabular-money min-w-[22px] text-center text-xs font-bold">
                                    {weight}×
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Add one share for ${p.name} on ${item.name}`}
                                    onClick={() =>
                                      onChangeWeight(
                                        itemIndex,
                                        p.client_id,
                                        (weight ?? 1) + 1,
                                      )
                                    }
                                    className="inline-flex size-7 items-center justify-center rounded-full transition-colors hover:bg-black/8 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
                                  >
                                    <Plus className="size-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <button
                              key={p.client_id}
                              type="button"
                              disabled={readOnly}
                              aria-pressed={active}
                              style={chipStyle}
                              onClick={() =>
                                onToggleAllocation?.(itemIndex, p.client_id)
                              }
                              className={cn(
                                "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border-[1.5px] pl-1.5 pr-3 text-[13px] font-semibold transition-all duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default",
                                !active &&
                                  "border-border bg-card text-muted-foreground hover:border-muted-foreground hover:text-foreground",
                              )}
                            >
                              <span
                                style={
                                  active
                                    ? { backgroundColor: color.solid, color: "#ffffff" }
                                    : undefined
                                }
                                className={cn(
                                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                                  !active && "bg-muted text-muted-foreground",
                                )}
                                aria-hidden="true"
                              >
                                {avatarInitials}
                              </span>
                              <span>{p.name}</span>
                              {active && (weight ?? 1) > 1 ? (
                                <span className="tabular-money text-xs opacity-80">
                                  {weight}×
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Decluttered receipt footer */}
        <div className="receipt-divider mx-4 flex flex-col gap-2 pb-[18px] pt-[15px] text-[13.5px] sm:mx-[22px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-muted-foreground">Subtotal</span>
            <Money
              amountMinor={split.items_subtotal_minor}
              currency={currency}
              variant="compact"
              className="font-semibold text-foreground"
            />
          </div>

          {adjustments.map((adj, idx) => {
            const isDiscount = adj.amount_minor < 0;
            const isEqual = (adj.distribution ?? "proportional") === "equal";
            return (
              <div
                key={`${adj.label}-${idx}`}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="min-w-0 truncate text-muted-foreground">
                  <strong className="font-medium text-foreground">
                    {adj.label}
                  </strong>
                  {isEqual ? (
                    <span className="ml-1.5 text-xs text-muted-foreground">
                      (equal)
                    </span>
                  ) : null}
                </span>
                <Money
                  amountMinor={adj.amount_minor}
                  currency={currency}
                  variant="compact"
                  signed
                  className={cn(
                    "shrink-0 font-semibold",
                    isDiscount
                      ? "text-[var(--status-credit-fg)]"
                      : "text-foreground",
                  )}
                />
              </div>
            );
          })}

          {split.included_tax_minor !== null ? (
            <div className="receipt-divider mt-0.5 flex items-baseline justify-between gap-3 pt-2 text-[12.5px] text-muted-foreground">
              <span>Incl. VAT (info)</span>
              <Money
                amountMinor={split.included_tax_minor}
                currency={currency}
                variant="compact"
                className="text-muted-foreground"
              />
            </div>
          ) : null}
        </div>
      </section>
      <div className="receipt-serrated" aria-hidden="true" />
    </div>
  );
}
