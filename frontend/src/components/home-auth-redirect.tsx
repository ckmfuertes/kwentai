"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api/client";
import { getSupabaseClient } from "@/lib/supabase/client";

/**
 * Redirects already-active signed-in users to /bills purely client-side so
 * Server Components never block on Supabase or Render Free cold starts.
 */
export function HomeAuthRedirect() {
  const router = useRouter();

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const controller = new AbortController();

    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session || controller.signal.aborted) return;

        const { data: profile, response } = await apiClient.GET("/api/v1/me", {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && response.ok && profile?.status === "active") {
          router.replace("/bills");
        }
      } catch {
        // Keep landing page visible if backend is waking or unreachable.
      }
    })();

    return () => controller.abort();
  }, [router]);

  return null;
}
