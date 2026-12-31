import createClient, { type Middleware } from "openapi-fetch";
import { getAccessToken } from "@/lib/supabase/client";
import type { components, paths } from "./schema";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

export type ApiSchemas = components["schemas"];
export type DemoBill = ApiSchemas["DemoBill"];
export type SplitPreviewRequest = ApiSchemas["SplitPreviewRequest"];
export type SplitPreviewParticipant = ApiSchemas["SplitPreviewParticipant"];
export type BillItemWrite = ApiSchemas["BillItemWrite"];
export type BillAllocationWrite = ApiSchemas["BillAllocationWrite"];
export type BillAdjustmentWrite = ApiSchemas["BillAdjustmentWrite"];
export type SplitResult = ApiSchemas["SplitResult"];
export type ParticipantSplit = ApiSchemas["ParticipantSplit"];
export type UnassignedSplit = ApiSchemas["UnassignedSplit"];
export type ProfileResponse = ApiSchemas["ProfileResponse"];
export type ProfileUpdateRequest = ApiSchemas["ProfileUpdateRequest"];
export type ReceiptScanResponse = ApiSchemas["ReceiptScanResponse"];
export type BillSummaryResponse = ApiSchemas["BillSummaryResponse"];
export type BillListResponse = ApiSchemas["BillListResponse"];
export type BillDetailResponse = ApiSchemas["BillDetailResponse"];
export type BillWriteRequest = ApiSchemas["BillWriteRequest"];
export type BillParticipantWrite = ApiSchemas["BillParticipantWrite"];
export type SharingResponse = ApiSchemas["SharingResponse"];
export type PublicBillResponse = ApiSchemas["PublicBillResponse"];

interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown> | null;
  };
  detail?: string;
}

const authMiddleware: Middleware = {
  async onRequest({ request }) {
    if (typeof window === "undefined") {
      return request;
    }
    const token = await getAccessToken();
    if (token && !request.headers.has("Authorization")) {
      request.headers.set("Authorization", `Bearer ${token}`);
    }
    return request;
  },
};

export const apiClient = createClient<paths>({
  baseUrl: API_BASE_URL,
});

apiClient.use(authMiddleware);

export function extractApiError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const body = error as ApiErrorEnvelope;
    if (typeof body.error?.message === "string" && body.error.message.trim()) {
      return body.error.message;
    }
    if (typeof body.detail === "string" && body.detail.trim()) {
      return body.detail;
    }
  }
  return fallback;
}

export async function pingHealthz(signal?: AbortSignal): Promise<boolean> {
  try {
    const { response } = await apiClient.GET("/healthz", { signal });
    return response.ok;
  } catch {
    return false;
  }
}

export interface ScanReceiptResult {
  ok: true;
  data: ReceiptScanResponse;
}

export interface ScanReceiptError {
  ok: false;
  status: number;
  message: string;
}

const SCAN_TIMEOUT_MS = 90_000;
const RETRYABLE_SCAN_STATUSES = new Set([502, 503]);

/**
 * Multipart receipt scan upload with 90s timeout and 1x auto-retry on 502/503
 * or network failure (for Render Free cold starts). Keeps the File/Blob in memory.
 */
export async function scanReceiptWithRetry(
  file: File | Blob,
  options?: { signal?: AbortSignal; filename?: string },
): Promise<ScanReceiptResult | ScanReceiptError> {
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const token = typeof window !== "undefined" ? await getAccessToken() : null;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS);

    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(timeoutId);
        return { ok: false, status: 0, message: "Scan cancelled." };
      }
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const formData = new FormData();
      const name =
        options?.filename ?? (file instanceof File ? file.name : "receipt.jpg");
      formData.append("file", file, name);

      const headers = new Headers();
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      const response = await fetch(`${API_BASE_URL}/api/v1/receipts/scan`, {
        method: "POST",
        headers,
        body: formData,
        signal: controller.signal,
      });

      if (response.ok) {
        const data = (await response.json()) as ReceiptScanResponse;
        return { ok: true, data };
      }

      if (RETRYABLE_SCAN_STATUSES.has(response.status) && attempt < maxAttempts) {
        continue;
      }

      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = null;
      }
      return {
        ok: false,
        status: response.status,
        message: extractApiError(
          errorBody,
          response.status === 503
            ? "The receipt scanner is waking up or temporarily unavailable. Please retry."
            : "Could not scan this receipt. Please try again.",
        ),
      };
    } catch (err) {
      if (options?.signal?.aborted) {
        return { ok: false, status: 0, message: "Scan cancelled." };
      }
      if (attempt < maxAttempts) {
        continue;
      }
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      return {
        ok: false,
        status: 0,
        message: isAbort
          ? "Scanning timed out while waiting for the server. Please retry."
          : "Network error while contacting the scanner. Please retry.",
      };
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  return {
    ok: false,
    status: 0,
    message: "Could not scan this receipt. Please retry.",
  };
}
