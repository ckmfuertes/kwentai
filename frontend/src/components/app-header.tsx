"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { User } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import {
  PROFILE_UPDATED_EVENT,
  ProfileModal,
} from "@/components/profile-modal";
import type { ProfileResponse } from "@/lib/api/client";
import { getParticipantInitials } from "@/lib/participant-colors";
import { getSupabaseClient } from "@/lib/supabase/client";
import { cn } from "cn";

export function AppHeader() {
  const pathname = usePathname();
  const isLogin = pathname?.startsWith("/login");
  const isBillsRoute = pathname?.startsWith("/bills") ?? false;

  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const onProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<ProfileResponse | null>).detail;
      setProfile(updated ?? null);
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);

    const supabase = getSupabaseClient();
    const listener = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setProfile(null);
      }
    });

    return () => {
      window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated);
      listener?.data.subscription.unsubscribe();
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[rgba(11,79,68,0.08)] bg-background/88 backdrop-blur-md">
        <div className="mx-auto flex h-[62px] w-full max-w-[1120px] items-center justify-between gap-3 px-5">
          <Link
            href={isBillsRoute ? "/bills" : "/"}
            className="inline-flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1 text-[18px] font-bold tracking-[-0.025em] text-foreground transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <BrandMark />
            <span>KwentAI</span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-2">
            {isBillsRoute ? (
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                aria-label="Profile settings"
                title={profile?.display_name ?? profile?.email ?? "Profile"}
                className="inline-flex min-h-10 max-w-[200px] items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3.5 text-sm font-semibold text-foreground transition-colors hover:border-[rgba(11,79,68,0.24)] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-accent-foreground"
                >
                  {profile?.display_name ? (
                    getParticipantInitials(profile.display_name)
                  ) : (
                    <User className="size-3.5" aria-hidden="true" />
                  )}
                </span>
                <span className="truncate">
                  {profile?.display_name?.trim() || "Profile"}
                </span>
              </button>
            ) : (
              <Link
                href="/login"
                className={cn(
                  "inline-flex min-h-10 items-center rounded-full border px-[18px] text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  isLogin
                    ? "border-primary bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]"
                    : "border-border bg-card text-foreground hover:border-[rgba(11,79,68,0.24)] hover:bg-muted",
                )}
              >
                Log in
              </Link>
            )}
          </nav>
        </div>
      </header>

      {isBillsRoute ? (
        <ProfileModal
          open={profileOpen}
          onOpenChange={setProfileOpen}
          profile={profile}
          onProfileUpdated={setProfile}
        />
      ) : null}
    </>
  );
}
