"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { AlertCircle, Camera, PenLine, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  scanReceiptWithRetry,
  type ReceiptScanResponse,
} from "@/lib/api/client";
import {
  compressReceiptImage,
  type CompressedReceiptImage,
} from "@/lib/image-compress";

interface ReceiptUploadCardProps {
  onScanned: (result: ReceiptScanResponse) => void;
  onStartManual: () => void;
}

function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ReceiptUploadCard({
  onScanned,
  onStartManual,
}: ReceiptUploadCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);

  const [compressed, setCompressed] = useState<CompressedReceiptImage | null>(
    null,
  );
  const [phase, setPhase] = useState<
    "idle" | "compressing" | "scanning" | "error"
  >("idle");
  const [isWaking, setIsWaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const runScan = async (image: CompressedReceiptImage) => {
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setPhase("scanning");
    setErrorMsg(null);
    setCanRetry(false);
    setIsWaking(false);

    const wakeTimer = setTimeout(() => {
      if (!controller.signal.aborted) {
        setIsWaking(true);
      }
    }, 1800);

    try {
      const result = await scanReceiptWithRetry(image.blob, {
        signal: controller.signal,
        filename: image.filename,
      });
      clearTimeout(wakeTimer);
      if (controller.signal.aborted) return;

      if (result.ok) {
        onScanned(result.data);
        return;
      }

      setPhase("error");
      setErrorMsg(result.message);
      setCanRetry(
        result.status === 0 || result.status === 502 || result.status === 503,
      );
    } catch {
      clearTimeout(wakeTimer);
      if (controller.signal.aborted) return;
      setPhase("error");
      setErrorMsg("Could not scan this receipt right now. Please retry.");
      setCanRetry(true);
    }
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setPhase("compressing");
    setErrorMsg(null);
    setCanRetry(false);

    try {
      const prepared = await compressReceiptImage(file);
      setCompressed(prepared);
      await runScan(prepared);
    } catch (err) {
      setCompressed(null);
      setPhase("error");
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not read this image. Try another photo.",
      );
      setCanRetry(false);
    }
  };

  const handleOpenPicker = () => {
    inputRef.current?.click();
  };

  const busy = phase === "compressing" || phase === "scanning";

  return (
    <div className="shadow-card rounded-[22px] border border-border bg-card p-6 sm:p-8">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="sr-only"
        onChange={(e) => void handleFileSelected(e)}
      />

      <div className="mx-auto max-w-[460px] text-center">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Camera className="size-6" aria-hidden="true" />
        </div>

        <h1 className="mt-4 text-[25px] font-bold tracking-[-0.025em] text-foreground">
          Start a new bill
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Snap or upload a receipt photo to fill in the items automatically, or
          enter them yourself. Photos are resized in your browser and never
          saved.
        </p>

        {busy ? (
          <div className="mt-6 rounded-[18px] border border-border bg-muted/60 px-5 py-6">
            <div className="shimmer-bar mx-auto h-3 w-44 rounded-full" />
            <p className="mt-3 text-[15px] font-semibold text-foreground">
              {phase === "compressing"
                ? "Preparing your photo…"
                : isWaking
                  ? "Waking up the scanner and reading your receipt…"
                  : "Reading your receipt…"}
            </p>
            {compressed ? (
              <p className="tabular-money mt-1 text-xs text-muted-foreground">
                Resized to {compressed.width}×{compressed.height} (
                {formatKb(compressed.blob.size)}) in memory
              </p>
            ) : null}
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button
              type="button"
              onClick={handleOpenPicker}
              className="min-h-12 rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] hover:bg-[var(--primary-hover)]"
            >
              <Upload className="size-4" aria-hidden="true" />
              <span>Snap or upload receipt</span>
            </Button>

            <button
              type="button"
              onClick={onStartManual}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card px-6 text-[15px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <PenLine className="size-4" aria-hidden="true" />
              <span>Enter manually</span>
            </button>
          </div>
        )}

        {phase === "error" && errorMsg ? (
          <div
            role="alert"
            className="mt-5 rounded-[16px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 text-left text-sm text-[var(--status-danger-fg)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Couldn&apos;t read this receipt</p>
                <p className="mt-1 opacity-90">{errorMsg}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canRetry && compressed ? (
                    <Button
                      type="button"
                      onClick={() => void runScan(compressed)}
                      className="min-h-10 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      <span>Retry Scan</span>
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleOpenPicker}
                    className="inline-flex min-h-10 items-center justify-center rounded-full border border-[var(--status-danger-border)] bg-white px-4 text-xs font-semibold text-[var(--status-danger-fg)] hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Try another photo
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
