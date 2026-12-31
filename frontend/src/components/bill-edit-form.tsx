"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { makeId, type BillDraftState } from "@/lib/bill-draft";
import { SUPPORTED_CURRENCIES, type Currency } from "@/lib/money";
import { getParticipantColor } from "@/lib/participant-colors";
import { cn } from "cn";

interface BillEditFormProps {
  draft: BillDraftState;
  disabled?: boolean;
  onUpdateDraft: (
    updater: (prev: BillDraftState) => BillDraftState,
    preview?: "none" | "typing" | "instant",
  ) => void;
  onChangePayer: (participantClientId: string) => void;
  onRemoveParticipant: (clientId: string) => void;
}

export function BillEditForm({
  draft,
  disabled = false,
  onUpdateDraft,
  onChangePayer,
  onRemoveParticipant,
}: BillEditFormProps) {
  const [newPersonName, setNewPersonName] = useState("");

  const handleAddParticipant = () => {
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    setNewPersonName("");
    onUpdateDraft((prev) => {
      const nextClientId = makeId();
      return {
        ...prev,
        paidByClientId: prev.paidByClientId ?? nextClientId,
        participants: [
          ...prev.participants,
          {
            clientId: nextClientId,
            id: null,
            name: trimmed,
            isPaid: false,
            paidAt: null,
            paidAmountMinor: null,
          },
        ],
      };
    });
  };

  const handleMoveParticipant = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    onUpdateDraft((prev) => {
      if (target < 0 || target >= prev.participants.length) return prev;
      const next = [...prev.participants];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, participants: next };
    });
  };

  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-5 border-0 p-0 disabled:opacity-75"
    >
      {/* Bill details */}
      <section className="shadow-card space-y-4 rounded-[22px] border border-border bg-card p-5">
        <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
          Bill details
        </h2>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label
              htmlFor="bill-title"
              className="text-[13px] font-semibold text-foreground"
            >
              Title
            </Label>
            <Input
              id="bill-title"
              maxLength={200}
              value={draft.title}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({ ...prev, title: e.target.value }),
                  "none",
                )
              }
              placeholder="Manam Dinner, BGC"
              className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="bill-date"
              className="text-[13px] font-semibold text-foreground"
            >
              Date
            </Label>
            <Input
              id="bill-date"
              type="date"
              value={draft.billDate}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({
                    ...prev,
                    billDate: e.target.value,
                  }),
                  "none",
                )
              }
              className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="bill-currency"
              className="text-[13px] font-semibold text-foreground"
            >
              Currency
            </Label>
            <select
              id="bill-currency"
              value={draft.currency}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({
                    ...prev,
                    currency: e.target.value as Currency,
                  }),
                  "none",
                )
              }
              className="h-[46px] w-full rounded-[14px] border border-input bg-background px-3.5 text-[15px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
            >
              {SUPPORTED_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="printed-total"
              className="text-[13px] font-semibold text-foreground"
            >
              Printed total{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id="printed-total"
              inputMode="decimal"
              value={draft.printedTotalInput}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({
                    ...prev,
                    printedTotalInput: e.target.value,
                  }),
                  "typing",
                )
              }
              placeholder="1525.00"
              className="tabular-money h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="included-vat"
              className="text-[13px] font-semibold text-foreground"
            >
              Incl. VAT (info){" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id="included-vat"
              inputMode="decimal"
              value={draft.includedTaxInput}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({
                    ...prev,
                    includedTaxInput: e.target.value,
                  }),
                  "typing",
                )
              }
              placeholder="148.93"
              className="tabular-money h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label
              htmlFor="payment-note"
              className="text-[13px] font-semibold text-foreground"
            >
              Payment note{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <textarea
              id="payment-note"
              rows={3}
              maxLength={500}
              value={draft.paymentNote}
              onChange={(e) =>
                onUpdateDraft(
                  (prev) => ({
                    ...prev,
                    paymentNote: e.target.value,
                  }),
                  "none",
                )
              }
              placeholder="GCash 0917 000 0000 · Juan D."
              className="min-h-24 w-full resize-y rounded-[14px] border border-input bg-background px-3.5 py-2.5 text-[15px] leading-snug text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
            />
          </div>
        </div>
      </section>

      {/* People */}
      <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
            People
          </h2>
          <span className="text-xs text-muted-foreground">
            Order breaks rounding ties
          </span>
        </div>

        <div className="space-y-2">
          {draft.participants.map((p, idx) => {
            const color = getParticipantColor(idx);
            const isPayer = draft.paidByClientId === p.clientId;
            return (
              <div
                key={p.clientId}
                className="flex items-center gap-2 rounded-[14px] border border-border bg-background p-2"
              >
                <span
                  style={{ backgroundColor: color.solid }}
                  className="ml-1.5 size-3 shrink-0 rounded-full"
                  aria-hidden="true"
                />
                <Input
                  aria-label={`Person ${idx + 1} name`}
                  maxLength={120}
                  value={p.name}
                  onChange={(e) =>
                    onUpdateDraft(
                      (prev) => ({
                        ...prev,
                        participants: prev.participants.map((item) =>
                          item.clientId === p.clientId
                            ? { ...item, name: e.target.value }
                            : item,
                        ),
                      }),
                      "typing",
                    )
                  }
                  className="h-10 flex-1 border-0 bg-transparent px-1.5 text-[15px] font-medium focus-visible:ring-1"
                />
                <button
                  type="button"
                  onClick={() => onChangePayer(p.clientId)}
                  aria-pressed={isPayer}
                  className={cn(
                    "inline-flex min-h-8 shrink-0 items-center rounded-full border px-2.5 text-[11.5px] font-semibold transition-colors",
                    isPayer
                      ? "border-foreground bg-foreground text-white"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  Payer
                </button>
                <div className="flex shrink-0 items-center">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    aria-label={`Move ${p.name} up`}
                    onClick={() => handleMoveParticipant(idx, -1)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === draft.participants.length - 1}
                    aria-label={`Move ${p.name} down`}
                    onClick={() => handleMoveParticipant(idx, 1)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => onRemoveParticipant(p.clientId)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)]"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-2">
          <Input
            placeholder="Add a friend's name"
            maxLength={120}
            value={newPersonName}
            onChange={(e) => setNewPersonName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddParticipant();
              }
            }}
            className="h-11 flex-1 rounded-[14px] bg-background px-3.5 text-[15px]"
          />
          <Button
            type="button"
            onClick={handleAddParticipant}
            disabled={disabled || !newPersonName.trim()}
            className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
      </section>

      {/* Items */}
      <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
              Items
            </h2>
            <p className="text-xs text-muted-foreground">
              Line total is the combined price for that row, not per piece.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateDraft((prev) => ({
                ...prev,
                items: [
                  ...prev.items,
                  {
                    localId: makeId(),
                    name: "",
                    quantityInput: "1",
                    lineTotalInput: "",
                    allocations: [],
                  },
                ],
              }))
            }
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add item</span>
          </button>
        </div>

        {draft.items.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
            No items yet. Tap &ldquo;Add item&rdquo; above.
          </p>
        ) : (
          <div className="space-y-2.5">
            <div
              aria-hidden="true"
              className="hidden grid-cols-[minmax(0,1fr)_72px_108px_36px] gap-2 px-2 text-[11px] font-semibold text-muted-foreground sm:grid"
            >
              <span>Item</span>
              <span>Qty</span>
              <span>Line total</span>
              <span />
            </div>
            {draft.items.map((item, idx) => (
              <div
                key={item.localId}
                className="grid grid-cols-[minmax(0,1fr)_72px_108px_auto] items-center gap-2 rounded-[14px] border border-border bg-background p-2 max-sm:grid-cols-2"
              >
                <div className="space-y-1 max-sm:col-span-2">
                  <span
                    aria-hidden="true"
                    className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                  >
                    Item
                  </span>
                  <Input
                    aria-label={`Item ${idx + 1} name`}
                    placeholder="Item name"
                    maxLength={200}
                    value={item.name}
                    onChange={(e) =>
                      onUpdateDraft(
                        (prev) => ({
                          ...prev,
                          items: prev.items.map((row) =>
                            row.localId === item.localId
                              ? { ...row, name: e.target.value }
                              : row,
                          ),
                        }),
                        "typing",
                      )
                    }
                    className="h-10 rounded-[10px] bg-card px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <span
                    aria-hidden="true"
                    className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                  >
                    Qty
                  </span>
                  <Input
                    aria-label={`Item ${idx + 1} quantity`}
                    type="text"
                    inputMode="numeric"
                    placeholder="1"
                    value={item.quantityInput}
                    onChange={(e) => {
                      const nextValue = e.target.value.replace(/[^\d]/g, "");
                      onUpdateDraft(
                        (prev) => ({
                          ...prev,
                          items: prev.items.map((row) =>
                            row.localId === item.localId
                              ? { ...row, quantityInput: nextValue }
                              : row,
                          ),
                        }),
                        "typing",
                      );
                    }}
                    className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <span
                    aria-hidden="true"
                    className="block px-1 text-[11px] font-semibold text-muted-foreground sm:hidden"
                  >
                    Line total
                  </span>
                  <Input
                    aria-label={`Item ${idx + 1} line total`}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={item.lineTotalInput}
                    onChange={(e) =>
                      onUpdateDraft(
                        (prev) => ({
                          ...prev,
                          items: prev.items.map((row) =>
                            row.localId === item.localId
                              ? { ...row, lineTotalInput: e.target.value }
                              : row,
                          ),
                        }),
                        "typing",
                      )
                    }
                    className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove item ${item.name || idx + 1}`}
                  onClick={() =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      items: prev.items.filter(
                        (row) => row.localId !== item.localId,
                      ),
                    }))
                  }
                  className="inline-flex size-9 items-center justify-center justify-self-end rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] max-sm:col-span-2"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Adjustments */}
      <section className="shadow-card space-y-3.5 rounded-[22px] border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-foreground">
              Charges &amp; discounts
            </h2>
            <p className="text-xs text-muted-foreground">
              Use negative amounts for discounts (e.g. -50.00).
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateDraft((prev) => ({
                ...prev,
                adjustments: [
                  ...prev.adjustments,
                  {
                    localId: makeId(),
                    label: "",
                    amountInput: "",
                    distribution: "proportional",
                  },
                ],
              }))
            }
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        {draft.adjustments.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-border py-5 text-center text-sm text-muted-foreground">
            No service charges, delivery fees, or discounts.
          </p>
        ) : (
          <div className="space-y-2.5">
            {draft.adjustments.map((adj, idx) => (
              <div
                key={adj.localId}
                className="grid grid-cols-[minmax(0,1fr)_108px_126px_auto] items-center gap-2 rounded-[14px] border border-border bg-background p-2 max-sm:grid-cols-2"
              >
                <Input
                  aria-label={`Adjustment ${idx + 1} label`}
                  placeholder="Service charge"
                  maxLength={120}
                  value={adj.label}
                  onChange={(e) =>
                    onUpdateDraft(
                      (prev) => ({
                        ...prev,
                        adjustments: prev.adjustments.map((row) =>
                          row.localId === adj.localId
                            ? { ...row, label: e.target.value }
                            : row,
                        ),
                      }),
                      "typing",
                    )
                  }
                  className="h-10 rounded-[10px] bg-card px-3 text-sm max-sm:col-span-2"
                />
                <Input
                  aria-label={`Adjustment ${idx + 1} amount`}
                  inputMode="text"
                  placeholder="-50.00"
                  value={adj.amountInput}
                  onChange={(e) =>
                    onUpdateDraft(
                      (prev) => ({
                        ...prev,
                        adjustments: prev.adjustments.map((row) =>
                          row.localId === adj.localId
                            ? { ...row, amountInput: e.target.value }
                            : row,
                        ),
                      }),
                      "typing",
                    )
                  }
                  className="tabular-money h-10 rounded-[10px] bg-card px-2.5 text-sm"
                />
                <select
                  aria-label={`Adjustment ${idx + 1} split mode`}
                  value={adj.distribution}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      adjustments: prev.adjustments.map((row) =>
                        row.localId === adj.localId
                          ? {
                              ...row,
                              distribution: e.target.value as
                                | "proportional"
                                | "equal",
                            }
                          : row,
                      ),
                    }))
                  }
                  className="h-10 rounded-[10px] border border-input bg-card px-2 text-xs font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
                >
                  <option value="proportional">Proportional</option>
                  <option value="equal">Equal</option>
                </select>
                <button
                  type="button"
                  aria-label={`Remove adjustment ${adj.label || idx + 1}`}
                  onClick={() =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      adjustments: prev.adjustments.filter(
                        (row) => row.localId !== adj.localId,
                      ),
                    }))
                  }
                  className="inline-flex size-9 items-center justify-center justify-self-end rounded-full text-muted-foreground hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] max-sm:col-span-2"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </fieldset>
  );
}
