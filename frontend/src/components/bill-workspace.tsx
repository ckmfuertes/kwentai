"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Save,
} from "lucide-react";
import { BillEditForm } from "@/components/bill-edit-form";
import { BillSharePanel } from "@/components/bill-share-panel";
import { MobileTotalBar } from "@/components/mobile-total-bar";
import { ReceiptLedger } from "@/components/receipt-ledger";
import { ReceiptUploadCard } from "@/components/receipt-upload-card";
import { SplitBreakdown } from "@/components/split-breakdown";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  apiClient,
  extractApiError,
  type BillDetailResponse,
  type ParticipantSplit,
  type ProfileResponse,
  type ReceiptScanResponse,
} from "@/lib/api/client";
import {
  buildInitialNewDraft,
  draftFromBillDetail,
  draftFromScannedReceipt,
  emptySplitResult,
  toPreviewPayload,
  validateAndBuildWriteRequest,
  type BillDraftState,
} from "@/lib/bill-draft";
import { formatMinor } from "@/lib/money";
import { useSplitPreview } from "@/lib/use-split-preview";
import { cn } from "cn";

interface BillWorkspaceProps {
  mode: "new" | "edit";
  profile: ProfileResponse;
  initialBill?: BillDetailResponse;
}

export function BillWorkspace({
  mode,
  profile,
  initialBill,
}: BillWorkspaceProps) {
  const router = useRouter();

  const [newStep, setNewStep] = useState<"upload" | "editor">(
    mode === "new" ? "upload" : "editor",
  );
  const [activeTab, setActiveTab] = useState<"assign" | "edit">(
    mode === "edit" ? "assign" : "edit",
  );
  const [billMeta, setBillMeta] = useState<{
    id: string;
    shareSlug: string;
    isPublic: boolean;
  } | null>(
    initialBill
      ? {
          id: initialBill.id,
          shareSlug: initialBill.share_slug,
          isPublic: initialBill.is_public,
        }
      : null,
  );

  const [draft, setDraft] = useState<BillDraftState>(() =>
    initialBill ? draftFromBillDetail(initialBill) : buildInitialNewDraft(profile),
  );
  const [isDirty, setIsDirty] = useState(mode === "new");
  const [ocrWarnings, setOcrWarnings] = useState<string[]>([]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const [togglingParticipantId, setTogglingParticipantId] = useState<
    string | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [sharingBusy, setSharingBusy] = useState(false);
  const [pendingShareConfirm, setPendingShareConfirm] = useState<
    null | "enable" | "copy"
  >(null);
  const [deleting, setDeleting] = useState(false);

  const draftRef = useRef<BillDraftState>(draft);
  const isDirtyRef = useRef(isDirty);

  useEffect(() => {
    draftRef.current = draft;
    isDirtyRef.current = isDirty;
  }, [draft, isDirty]);

  const {
    split,
    isPreviewing,
    previewError,
    pulseKey,
    schedulePreview,
    cancelPendingPreview,
    replaceSplit,
    setPreviewError,
  } = useSplitPreview({
    initialSplit: initialBill ? initialBill.split : emptySplitResult(),
    hasInitialBaseline: Boolean(initialBill),
    defaultDelayMs: 220,
    fallbackErrorMessage: "Could not update totals right now.",
  });

  const hasUnsavedContent =
    isDirty &&
    (billMeta !== null ||
      draft.title.trim().length > 0 ||
      draft.items.length > 0 ||
      draft.adjustments.length > 0);

  useEffect(() => {
    if (!hasUnsavedContent) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedContent]);

  const updateDraft = (
    updater: (prev: BillDraftState) => BillDraftState,
    preview: "none" | "typing" | "instant" = "instant",
  ) => {
    if (saving) return;
    const next = updater(draftRef.current);
    draftRef.current = next;
    isDirtyRef.current = true;
    setDraft(next);
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
    setActionError(null);
    setPendingShareConfirm(null);
    if (preview !== "none") {
      schedulePreview(toPreviewPayload(next), preview === "typing" ? 450 : 220);
    }
  };

  const handleScanned = (result: ReceiptScanResponse) => {
    const scannedDraft = draftFromScannedReceipt(result, profile);
    draftRef.current = scannedDraft;
    isDirtyRef.current = true;
    setOcrWarnings(result.receipt.warnings ?? []);
    setDraft(scannedDraft);
    setIsDirty(true);
    setNewStep("editor");
    setActiveTab("assign");
    schedulePreview(toPreviewPayload(scannedDraft));
  };

  const handleStartManual = () => {
    const fresh = buildInitialNewDraft(profile);
    draftRef.current = fresh;
    isDirtyRef.current = true;
    setOcrWarnings([]);
    setDraft(fresh);
    setIsDirty(true);
    setNewStep("editor");
    setActiveTab("edit");
    schedulePreview(toPreviewPayload(fresh));
  };

  const handleToggleAllocation = (
    itemIndex: number,
    participantClientId: string,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => {
        if (idx !== itemIndex) return item;
        const exists = item.allocations.some(
          (a) => a.participantClientId === participantClientId,
        );
        return {
          ...item,
          allocations: exists
            ? item.allocations.filter(
                (a) => a.participantClientId !== participantClientId,
              )
            : [...item.allocations, { participantClientId, weight: 1 }],
        };
      }),
    }));
  };

  const handleChangeWeight = (
    itemIndex: number,
    participantClientId: string,
    nextWeight: number,
  ) => {
    updateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, idx) => {
        if (idx !== itemIndex) return item;
        return {
          ...item,
          allocations:
            nextWeight <= 0
              ? item.allocations.filter(
                  (a) => a.participantClientId !== participantClientId,
                )
              : item.allocations.map((a) =>
                  a.participantClientId === participantClientId
                    ? { ...a, weight: nextWeight }
                    : a,
                ),
        };
      }),
    }));
  };

  const handleChangePayer = (participantClientId: string) => {
    updateDraft((prev) => ({
      ...prev,
      paidByClientId: participantClientId,
      participants: prev.participants.map((p) =>
        p.clientId === participantClientId
          ? { ...p, isPaid: false, paidAt: null, paidAmountMinor: null }
          : p,
      ),
    }));
  };

  const handleRemoveParticipant = (clientId: string) => {
    updateDraft((prev) => {
      const remaining = prev.participants.filter((p) => p.clientId !== clientId);
      return {
        ...prev,
        participants: remaining,
        paidByClientId:
          prev.paidByClientId === clientId
            ? (remaining[0]?.clientId ?? null)
            : prev.paidByClientId,
        items: prev.items.map((item) => ({
          ...item,
          allocations: item.allocations.filter(
            (a) => a.participantClientId !== clientId,
          ),
        })),
      };
    });
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaveSuccess(null);
    setActionError(null);

    const validated = validateAndBuildWriteRequest(draft);
    if (!validated.ok) {
      setSaveError(validated.message);
      setActiveTab("edit");
      return;
    }

    setSaving(true);
    cancelPendingPreview();

    try {
      if (billMeta) {
        const { data, error, response } = await apiClient.PUT(
          "/api/v1/bills/{bill_id}",
          {
            params: { path: { bill_id: billMeta.id } },
            body: validated.payload,
          },
        );
        if (!response.ok || !data) {
          setSaveError(extractApiError(error, "Could not save this bill."));
          return;
        }
        const nextDraft = draftFromBillDetail(data);
        draftRef.current = nextDraft;
        isDirtyRef.current = false;
        setDraft(nextDraft);
        replaceSplit(data.split, true);
        setBillMeta({
          id: data.id,
          shareSlug: data.share_slug,
          isPublic: data.is_public,
        });
        setIsDirty(false);
        setSaveSuccess("Saved");
        setTimeout(() => setSaveSuccess(null), 2500);
      } else {
        const { data, error, response } = await apiClient.POST("/api/v1/bills", {
          body: validated.payload,
        });
        if (!response.ok || !data) {
          setSaveError(extractApiError(error, "Could not create this bill."));
          return;
        }
        // Reset before navigating so Next.js 16 Cache Components (<Activity>)
        // never restores the just-saved bill when revisiting /bills/new.
        const freshDraft = buildInitialNewDraft(profile);
        draftRef.current = freshDraft;
        isDirtyRef.current = true;
        setNewStep("upload");
        setActiveTab("edit");
        setDraft(freshDraft);
        replaceSplit(emptySplitResult(), false);
        setOcrWarnings([]);
        setPreviewError(null);
        setSaveError(null);
        setSaveSuccess(null);
        setIsDirty(true);
        router.replace(`/bills/${data.id}`);
      }
    } catch {
      setSaveError("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const findParticipantDbId = (splitParticipantId: string): string | null => {
    const match = draft.participants.find(
      (p) => p.clientId === splitParticipantId || p.id === splitParticipantId,
    );
    return match?.id ?? null;
  };

  const handleTogglePaid = async (person: ParticipantSplit) => {
    if (!billMeta || isDirty || person.is_payer || togglingParticipantId !== null) {
      return;
    }
    const dbId = findParticipantDbId(person.participant_id);
    if (!dbId) return;

    setTogglingParticipantId(dbId);
    setActionError(null);

    try {
      const { data, error, response } = await apiClient.PATCH(
        "/api/v1/bills/{bill_id}/participants/{participant_id}/payment",
        {
          params: { path: { bill_id: billMeta.id, participant_id: dbId } },
          body: { is_paid: !person.is_paid },
        },
      );
      if (!response.ok || !data) {
        setActionError(
          extractApiError(error, "Could not update payment status."),
        );
        return;
      }
      if (isDirtyRef.current) {
        const updated = data.participants.find((p) => p.id === dbId);
        if (updated) {
          const next = {
            ...draftRef.current,
            participants: draftRef.current.participants.map((p) =>
              p.id === dbId
                ? {
                    ...p,
                    isPaid: updated.is_paid,
                    paidAt: updated.paid_at,
                    paidAmountMinor: updated.paid_amount_minor,
                  }
                : p,
            ),
          };
          draftRef.current = next;
          setDraft(next);
        }
        return;
      }
      const nextDraft = draftFromBillDetail(data);
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      replaceSplit(data.split, true);
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setTogglingParticipantId(null);
    }
  };

  const applySharingUpdate = async (body: {
    is_public?: boolean | null;
    rotate_slug?: boolean;
  }): Promise<boolean> => {
    if (!billMeta || isDirty) return false;
    setSharingBusy(true);
    setActionError(null);
    try {
      const { data, error, response } = await apiClient.PATCH(
        "/api/v1/bills/{bill_id}/sharing",
        {
          params: { path: { bill_id: billMeta.id } },
          body: {
            is_public: body.is_public,
            rotate_slug: body.rotate_slug ?? false,
          },
        },
      );
      if (!response.ok || !data) {
        setActionError(
          extractApiError(error, "Could not update share settings."),
        );
        return false;
      }
      setBillMeta((prev) =>
        prev
          ? {
              ...prev,
              shareSlug: data.share_slug,
              isPublic: data.is_public,
            }
          : prev,
      );
      setPendingShareConfirm(null);
      return true;
    } catch {
      setActionError("Could not reach the server. Please try again.");
      return false;
    } finally {
      setSharingBusy(false);
    }
  };

  const handleDeleteBill = async () => {
    if (!billMeta) return;
    setDeleting(true);
    setActionError(null);
    try {
      const { error, response } = await apiClient.DELETE(
        "/api/v1/bills/{bill_id}",
        {
          params: { path: { bill_id: billMeta.id } },
        },
      );
      if (!response.ok) {
        setActionError(extractApiError(error, "Could not delete this bill."));
        return;
      }
      router.replace("/bills");
    } catch {
      setActionError("Could not reach the server. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const hasUnassigned =
    split.unassigned.total_minor !== 0 || split.unassigned.items.length > 0;
  const delta = split.reconciliation_delta_minor;
  const hasDelta = delta !== null && delta !== 0;

  const warningMessage = useMemo(() => {
    const parts: string[] = [];
    if (hasUnassigned) {
      parts.push(
        `${formatMinor(split.unassigned.total_minor, draft.currency)} still needs a name`,
      );
    }
    if (hasDelta && delta !== null) {
      parts.push(
        `receipt total is off by ${formatMinor(delta, draft.currency, { signed: true })}`,
      );
    }
    if (parts.length === 0) return null;
    return `Heads up: ${parts.join(" and ")}. Share anyway?`;
  }, [hasUnassigned, hasDelta, delta, split.unassigned.total_minor, draft.currency]);

  const previewDraft = useMemo(() => toPreviewPayload(draft), [draft]);

  const renderPaidAction = billMeta
    ? (person: ParticipantSplit) => {
        if (person.is_payer) return null;
        const dbId = findParticipantDbId(person.participant_id);
        const busy = dbId !== null && togglingParticipantId === dbId;
        const disabled =
          isDirty || saving || togglingParticipantId !== null || !dbId;

        return (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => void handleTogglePaid(person)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55",
                person.is_paid
                  ? "border-border bg-muted text-foreground hover:bg-card"
                  : "border-primary bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]",
              )}
            >
              {busy ? (
                "Updating…"
              ) : person.is_paid ? (
                <>Mark unpaid</>
              ) : (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>Mark paid</span>
                </>
              )}
            </button>
            {isDirty ? (
              <span className="text-[11px] text-muted-foreground">
                Save changes first
              </span>
            ) : null}
          </div>
        );
      }
    : undefined;

  if (mode === "new" && newStep === "upload") {
    return (
      <div className="mx-auto w-full max-w-[720px] px-4 py-8 pb-16 sm:px-5">
        <Link
          href="/bills"
          className="mb-5 inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>My bills</span>
        </Link>

        <ReceiptUploadCard
          onScanned={handleScanned}
          onStartManual={handleStartManual}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-28 pt-5 sm:px-5 lg:pb-16">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/bills"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Bills</span>
          </Link>
          {isDirty ? (
            <span className="inline-flex items-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-warn-fg)]">
              Unsaved
            </span>
          ) : saveSuccess ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-paid-fg)]">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {saveSuccess}
            </span>
          ) : null}
        </div>

        <Button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_22px_-12px_rgba(0,0,0,0.3)] hover:bg-[var(--primary-hover)]"
        >
          <Save className="size-4" aria-hidden="true" />
          <span>{saving ? "Saving…" : "Save"}</span>
        </Button>
      </div>

      {saveError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {previewError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{previewError}</span>
        </div>
      ) : null}

      {ocrWarnings.length > 0 ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-[14px] border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <strong className="block font-semibold">Quick scan check</strong>
            <ul className="list-disc space-y-0.5 pl-4 text-xs opacity-95">
              {ocrWarnings.map((warning, idx) => (
                <li key={idx}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as "assign" | "edit")}
          className="gap-4"
        >
          <TabsList className="grid w-full grid-cols-2 rounded-full bg-muted p-1 group-data-horizontal/tabs:h-[46px]">
            <TabsTrigger
              value="assign"
              className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
            >
              Assign items
            </TabsTrigger>
            <TabsTrigger
              value="edit"
              className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
            >
              Edit receipt
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assign" className="space-y-3">
            <ReceiptLedger
              title={draft.title || "Untitled bill"}
              billDate={draft.billDate}
              currency={draft.currency}
              draft={previewDraft}
              split={split}
              disabled={saving}
              onToggleAllocation={handleToggleAllocation}
              onChangeWeight={handleChangeWeight}
              onChangePayer={handleChangePayer}
            />
          </TabsContent>

          <TabsContent value="edit" className="space-y-5">
            <BillEditForm
              draft={draft}
              disabled={saving}
              onUpdateDraft={updateDraft}
              onChangePayer={handleChangePayer}
              onRemoveParticipant={handleRemoveParticipant}
            />
          </TabsContent>
        </Tabs>

        <div className={cn("space-y-4", !billMeta && "hidden lg:block")}>
          <div className="hidden lg:block">
            <SplitBreakdown
              split={split}
              currency={draft.currency}
              title={draft.title || "Untitled bill"}
              billDate={draft.billDate}
              paymentNote={draft.paymentNote || null}
              isUpdating={isPreviewing}
              pulseKey={pulseKey}
              renderParticipantAction={renderPaidAction}
              copyWarningMessage={warningMessage}
            />
          </div>

          {billMeta ? (
            <BillSharePanel
              shareSlug={billMeta.shareSlug}
              isPublic={billMeta.isPublic}
              isDirty={isDirty}
              disabled={saving}
              sharingBusy={sharingBusy}
              deleting={deleting}
              warningMessage={warningMessage}
              pendingShareConfirm={pendingShareConfirm}
              onPendingShareConfirmChange={setPendingShareConfirm}
              onUpdateSharing={applySharingUpdate}
              onDeleteBill={handleDeleteBill}
              onCopyError={setActionError}
            />
          ) : null}
        </div>
      </div>

      <MobileTotalBar
        split={split}
        currency={draft.currency}
        title={draft.title || "Untitled bill"}
        billDate={draft.billDate}
        paymentNote={draft.paymentNote || null}
        isUpdating={isPreviewing}
        renderParticipantAction={renderPaidAction}
        copyWarningMessage={warningMessage}
      />
    </div>
  );
}
