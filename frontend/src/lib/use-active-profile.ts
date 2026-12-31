"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PROFILE_UPDATED_EVENT } from "@/components/profile-modal";
import {
  apiClient,
  extractApiError,
  type ProfileResponse,
} from "@/lib/api/client";
import { getSupabaseClient } from "@/lib/supabase/client";

/**
 * Shared client-side session + active-profile gate for protected /bills* routes.
 * Redirects unauthenticated or non-active users to /login and keeps the profile
 * synchronized with ProfileModal updates.
 */
export function useActiveProfile() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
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
        setSessionReady(true);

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
      const updated = (event as CustomEvent<ProfileResponse | null>).detail;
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

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setIsWaking(false);
    setReloadKey((k) => k + 1);
  }, []);

  return { profile, sessionReady, loading, isWaking, error, retry };
}
