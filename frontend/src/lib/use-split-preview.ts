"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  apiClient,
  extractApiError,
  type SplitPreviewRequest,
  type SplitResult,
} from "@/lib/api/client";
import { splitSignature } from "@/lib/bill-draft";

interface UseSplitPreviewOptions {
  initialSplit: SplitResult;
  hasInitialBaseline?: boolean;
  defaultDelayMs?: number;
  retryOnce?: boolean;
  retryDelayMs?: number;
  fallbackErrorMessage?: string;
}

/**
 * Debounced client-side wrapper around POST /api/v1/split/preview with
 * AbortController cancellation, optional 1x cold-start retry, and pulse keys
 * that only tick when the server-computed split actually changes.
 */
export function useSplitPreview({
  initialSplit,
  hasInitialBaseline = true,
  defaultDelayMs = 220,
  retryOnce = false,
  retryDelayMs = 1500,
  fallbackErrorMessage = "Could not update totals right now.",
}: UseSplitPreviewOptions) {
  const [split, setSplit] = useState<SplitResult>(initialSplit);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastSigRef = useRef<string | null>(
    hasInitialBaseline ? splitSignature(initialSplit) : null,
  );

  const cancelPendingPreview = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelPendingPreview();
  }, [cancelPendingPreview]);

  const replaceSplit = useCallback(
    (nextSplit: SplitResult, trackBaseline = true) => {
      cancelPendingPreview();
      lastSigRef.current = trackBaseline ? splitSignature(nextSplit) : null;
      setSplit(nextSplit);
      setIsPreviewing(false);
      setPreviewError(null);
    },
    [cancelPendingPreview],
  );

  const schedulePreview = useCallback(
    (payload: SplitPreviewRequest, delayMs = defaultDelayMs) => {
      cancelPendingPreview();
      setIsPreviewing(true);
      setPreviewError(null);

      const maxAttempts = retryOnce ? 2 : 1;

      debounceRef.current = setTimeout(() => {
        const controller = new AbortController();
        abortRef.current = controller;

        void (async () => {
          let lastError: string | null = null;
          try {
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
              try {
                const { data, error, response } = await apiClient.POST(
                  "/api/v1/split/preview",
                  {
                    body: payload,
                    signal: controller.signal,
                  },
                );
                if (controller.signal.aborted) return;

                if (response.ok && data) {
                  const nextSig = splitSignature(data);
                  if (
                    lastSigRef.current !== null &&
                    lastSigRef.current !== nextSig
                  ) {
                    setPulseKey((k) => k + 1);
                  }
                  lastSigRef.current = nextSig;
                  setSplit(data);
                  setPreviewError(null);
                  return;
                }

                lastError = extractApiError(error, fallbackErrorMessage);
              } catch {
                if (controller.signal.aborted) return;
                lastError = retryOnce
                  ? fallbackErrorMessage
                  : "Connection lost while updating totals.";
              }

              if (attempt + 1 < maxAttempts) {
                await new Promise((resolve) =>
                  setTimeout(resolve, retryDelayMs),
                );
                if (controller.signal.aborted) return;
              }
            }

            setPreviewError(lastError ?? fallbackErrorMessage);
          } finally {
            if (!controller.signal.aborted) {
              setIsPreviewing(false);
            }
          }
        })();
      }, delayMs);
    },
    [
      cancelPendingPreview,
      defaultDelayMs,
      fallbackErrorMessage,
      retryDelayMs,
      retryOnce,
    ],
  );

  return {
    split,
    isPreviewing,
    previewError,
    pulseKey,
    schedulePreview,
    cancelPendingPreview,
    replaceSplit,
    setPreviewError,
  };
}
