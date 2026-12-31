"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { AlertCircle, CheckCircle2, LogOut, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  apiClient,
  extractApiError,
  type ProfileResponse,
} from "@/lib/api/client";
import { getSupabaseClient } from "@/lib/supabase/client";

export const PROFILE_UPDATED_EVENT = "kwentai:profile-updated";

interface ProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: ProfileResponse | null;
  onProfileUpdated?: (profile: ProfileResponse) => void;
}

function ProfileModalForm({
  profile,
  onOpenChange,
  onProfileUpdated,
}: {
  profile: ProfileResponse | null;
  onOpenChange: (open: boolean) => void;
  onProfileUpdated?: (profile: ProfileResponse) => void;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? "");
  const [defaultPaymentNote, setDefaultPaymentNote] = useState(
    profile?.default_payment_note ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    try {
      const { data, error: apiError, response } = await apiClient.PATCH(
        "/api/v1/me",
        {
          body: {
            display_name: displayName.trim() || null,
            default_payment_note: defaultPaymentNote.trim() || null,
          },
        },
      );

      if (!response.ok || !data) {
        setError(
          extractApiError(apiError, "Could not save your profile right now."),
        );
        return;
      }

      setSavedNotice(true);
      onProfileUpdated?.(data);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent<ProfileResponse>(PROFILE_UPDATED_EVENT, {
            detail: data,
          }),
        );
      }
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
      onOpenChange(false);
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
      <div className="space-y-1.5">
        <Label
          htmlFor="profile-display-name"
          className="text-[13px] font-semibold text-foreground"
        >
          Display name
        </Label>
        <Input
          id="profile-display-name"
          type="text"
          maxLength={120}
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            setSavedNotice(false);
          }}
          placeholder="Me"
          className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px]"
        />
        <p className="text-xs text-muted-foreground">
          Added automatically as the first person on new bills.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label
          htmlFor="profile-payment-note"
          className="text-[13px] font-semibold text-foreground"
        >
          Default payment note
        </Label>
        <textarea
          id="profile-payment-note"
          rows={3}
          maxLength={500}
          value={defaultPaymentNote}
          onChange={(e) => {
            setDefaultPaymentNote(e.target.value);
            setSavedNotice(false);
          }}
          placeholder="GCash 0917 000 0000 · Juan D."
          className="min-h-24 w-full resize-y rounded-[14px] border border-input bg-background px-3.5 py-2.5 text-[15px] leading-snug text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <p className="text-xs text-muted-foreground">
          Prefilled on new bills and included in your shared summary.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-sm text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {savedNotice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-[14px] border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-3 py-2.5 text-sm font-medium text-[var(--status-paid-fg)]"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>Saved</span>
        </div>
      ) : null}

      <div className="receipt-divider flex items-center justify-between gap-3 pt-4">
        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
          <span>{signingOut ? "Logging out…" : "Log out"}</span>
        </button>

        <Button
          type="submit"
          disabled={saving || !profile}
          className="min-h-11 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
        >
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

export function ProfileModal({
  open,
  onOpenChange,
  profile,
  onProfileUpdated,
}: ProfileModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <DialogPrimitive.Popup className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-card p-6 text-foreground shadow-[0_24px_60px_-20px_rgba(0,0,0,0.28)] transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 focus-visible:outline-none">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogPrimitive.Title className="text-[20px] font-bold tracking-[-0.02em] text-foreground">
                Profile settings
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-[13.5px] text-muted-foreground">
                {profile?.email ?? "Manage your default name and payment note."}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="Close profile settings"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="size-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <ProfileModalForm
            key={`${profile?.id ?? "none"}-${open ? "open" : "closed"}`}
            profile={profile}
            onOpenChange={onOpenChange}
            onProfileUpdated={onProfileUpdated}
          />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
