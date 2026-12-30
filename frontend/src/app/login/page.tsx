"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  apiClient,
  extractApiError,
  type ProfileResponse,
} from "@/lib/api/client";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

type AuthStage =
  | { kind: "loading" }
  | { kind: "unconfigured" }
  | { kind: "signed_out" }
  | { kind: "checking_profile"; email: string }
  | { kind: "profile"; profile: ProfileResponse }
  | { kind: "profile_error"; email: string; message: string; status?: number };

export default function LoginPage() {
  const router = useRouter();
  const [stage, setStage] = useState<AuthStage>(() =>
    isSupabaseConfigured() ? { kind: "loading" } : { kind: "unconfigured" },
  );
  const [authTab, setAuthTab] = useState<"signin" | "signup">("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const submittingRef = useRef(false);

  const loadProfile = useCallback(
    async (sessionEmail: string, signal?: AbortSignal) => {
      setStage({ kind: "checking_profile", email: sessionEmail });
      try {
        const { data, error, response } = await apiClient.GET("/api/v1/me", {
          signal,
        });
        if (signal?.aborted) return;

        if (response.ok && data) {
          if (data.status === "active") {
            router.replace("/bills");
            return;
          }
          setStage({ kind: "profile", profile: data });
          return;
        }

        const fallback =
          response.status === 404
            ? "Your login worked, but your KwentAI profile hasn't been provisioned yet."
            : "Could not verify your account status right now.";
        setStage({
          kind: "profile_error",
          email: sessionEmail,
          status: response.status,
          message: extractApiError(error, fallback),
        });
      } catch {
        if (signal?.aborted) return;
        setStage({
          kind: "profile_error",
          email: sessionEmail,
          message:
            "The server may still be waking up. Give it a moment and check again.",
        });
      }
    },
    [router],
  );

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return;
    }

    const controller = new AbortController();

    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (controller.signal.aborted) return;
      if (data.session?.user?.email) {
        const sessionEmail = data.session.user.email;
        try {
          const {
            data: profile,
            error,
            response,
          } = await apiClient.GET("/api/v1/me", { signal: controller.signal });
          if (controller.signal.aborted) return;

          if (response.ok && profile) {
            if (profile.status === "active") {
              router.replace("/bills");
              return;
            }
            setStage({ kind: "profile", profile });
            return;
          }

          const fallback =
            response.status === 404
              ? "Your login worked, but your KwentAI profile hasn't been provisioned yet."
              : "Could not verify your account status right now.";
          setStage({
            kind: "profile_error",
            email: sessionEmail,
            status: response.status,
            message: extractApiError(error, fallback),
          });
        } catch {
          if (controller.signal.aborted) return;
          setStage({
            kind: "profile_error",
            email: sessionEmail,
            message:
              "The server may still be waking up. Give it a moment and check again.",
          });
        }
      } else {
        setStage({ kind: "signed_out" });
      }
    })();

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!session?.user?.email) {
          setStage({ kind: "signed_out" });
        } else if (event === "SIGNED_IN" && !submittingRef.current) {
          void loadProfile(session.user.email, controller.signal);
        }
      },
    );

    return () => {
      controller.abort();
      listener.subscription.unsubscribe();
    };
  }, [router, loadProfile]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormNotice(null);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setFormError("Login is not configured in this environment.");
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedName = displayName.trim();

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (authTab === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) {
          setFormError(error.message);
          return;
        }
        await loadProfile(data.user?.email ?? trimmedEmail);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: trimmedName
            ? { data: { display_name: trimmedName } }
            : undefined,
        });
        if (error) {
          setFormError(error.message);
          return;
        }
        if (data.session) {
          await loadProfile(data.user?.email ?? trimmedEmail);
        } else {
          setFormNotice(
            "Check your inbox to confirm your email, then come back to log in. New accounts wait for manual approval before scanning unlocks.",
          );
          setAuthTab("signin");
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRecheck = async () => {
    const emailToCheck =
      stage.kind === "profile"
        ? stage.profile.email
        : stage.kind === "profile_error"
          ? stage.email
          : null;
    if (!emailToCheck) return;
    setRefreshing(true);
    await loadProfile(emailToCheck);
    setRefreshing(false);
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setDisplayName("");
    setEmail("");
    setPassword("");
    setShowPassword(false);
    setFormError(null);
    setFormNotice(null);
    setStage({ kind: "signed_out" });
  };

  return (
    <div className="luminous-auth-wash flex min-h-[calc(100dvh-62px-76px)] items-center justify-center px-5 py-10 pb-16">
      {stage.kind === "loading" || stage.kind === "checking_profile" ? (
        <div
          role="status"
          aria-label="Loading login"
          className="shadow-card w-full max-w-[430px] rounded-[22px] border border-neutral-200/80 bg-white p-7"
        >
          <Skeleton className="h-7 w-40 rounded-lg bg-neutral-200/80" />
          <Skeleton className="mt-2.5 h-4 w-64 rounded-md bg-neutral-200/70" />
          <Skeleton className="mt-5 h-[46px] w-full rounded-full bg-neutral-200/70" />
          <div className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-12 rounded-md bg-neutral-200/80" />
              <Skeleton className="h-[46px] w-full rounded-[14px] bg-neutral-100" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-16 rounded-md bg-neutral-200/80" />
              <Skeleton className="h-[46px] w-full rounded-[14px] bg-neutral-100" />
            </div>
            <Skeleton className="mt-2 h-[50px] w-full rounded-full bg-neutral-200/80" />
          </div>
          <Skeleton className="mx-auto mt-5 h-4 w-48 rounded-md bg-neutral-200/60" />
        </div>
      ) : null}

      {stage.kind === "unconfigured" ? (
        <div className="shadow-card w-full max-w-[430px] rounded-[22px] border border-border bg-card p-7 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]">
            <AlertCircle className="size-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-[22px] font-bold tracking-[-0.02em] text-foreground">
            Login isn&apos;t connected yet
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Set <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
            and{" "}
            <code className="font-mono text-xs">
              NEXT_PUBLIC_SUPABASE_ANON_KEY
            </code>{" "}
            in your local environment to enable accounts.
          </p>
          <Link
            href="/#live-demo"
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Try the live receipt
          </Link>
        </div>
      ) : null}

      {stage.kind === "profile" && stage.profile.status === "pending" ? (
        <div className="shadow-card w-full max-w-[430px] rounded-[22px] border border-border bg-card p-7">
          <span className="inline-flex items-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-1 text-[12.5px] font-semibold text-[var(--status-warn-fg)]">
            Waiting for approval
          </span>

          <h1 className="mt-3.5 text-[25px] font-bold tracking-[-0.025em] text-foreground">
            You&apos;re on the list.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            KwentAI keeps receipt scanning open to approved accounts so the free
            tier stays fast. Your login (
            <strong className="font-semibold text-foreground">
              {stage.profile.email}
            </strong>
            ) is queued and ready to be turned on.
          </p>

          <Link
            href="/#live-demo"
            className="mt-6 inline-flex min-h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Try the live receipt
          </Link>

          <p className="mt-2.5 text-center text-[12.5px] text-muted-foreground">
            Play with a sample bill right on the home page while you wait.
          </p>

          <div className="receipt-divider mt-5 flex items-center justify-between gap-2 pt-3.5">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRecheck()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60"
            >
              <RefreshCw
                className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Check again</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      ) : null}

      {stage.kind === "profile" && stage.profile.status === "disabled" ? (
        <div className="shadow-card w-full max-w-[430px] rounded-[22px] border border-border bg-card p-7">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-1 text-[12.5px] font-semibold text-[var(--status-danger-fg)]">
            <ShieldAlert className="size-3.5" aria-hidden="true" />
            Account disabled
          </span>

          <h1 className="mt-3.5 text-[25px] font-bold tracking-[-0.025em] text-foreground">
            This account is paused.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Access for{" "}
            <strong className="font-semibold text-foreground">
              {stage.profile.email}
            </strong>{" "}
            has been disabled. If you think this is a mistake, reach out to the
            app owner. You can still try the live receipt on the home page.
          </p>

          <Link
            href="/#live-demo"
            className="mt-6 inline-flex min-h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Try the live receipt
          </Link>

          <div className="receipt-divider mt-5 flex justify-center pt-3.5">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <LogOut className="size-3.5" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      ) : null}

      {stage.kind === "profile_error" ? (
        <div className="shadow-card w-full max-w-[430px] rounded-[22px] border border-border bg-card p-7">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-1 text-[12.5px] font-semibold text-[var(--status-warn-fg)]">
            <AlertCircle className="size-3.5" aria-hidden="true" />
            Couldn&apos;t check status
          </span>
          <h1 className="mt-3.5 text-[22px] font-bold tracking-[-0.02em] text-foreground">
            Try checking again
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {stage.message}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRecheck()}
              className="min-h-12 w-full rounded-full bg-primary text-[15px] font-semibold text-primary-foreground hover:bg-[var(--primary-hover)]"
            >
              <RefreshCw
                className={`size-4 ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Check again</span>
            </Button>
            <Link
              href="/#live-demo"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Try the live receipt
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-10 w-full items-center justify-center rounded-full text-[13px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              Log out
            </button>
          </div>
        </div>
      ) : null}

      {stage.kind === "signed_out" ? (
        <div className="shadow-card w-full max-w-[430px] rounded-[22px] border border-border bg-card p-7">
          <h1 className="text-[25px] font-bold tracking-[-0.025em] text-foreground">
            {authTab === "signin" ? "Welcome back" : "Create an account"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {authTab === "signin"
              ? "Log in to see your saved bills and scan new receipts."
              : "New accounts are approved manually before scanning is unlocked."}
          </p>

          <Tabs
            value={authTab}
            onValueChange={(value) => {
              setAuthTab(value as "signin" | "signup");
              setFormError(null);
              setFormNotice(null);
              setShowPassword(false);
            }}
            className="mt-5"
          >
            <TabsList className="grid w-full grid-cols-2 rounded-full bg-muted p-1 group-data-horizontal/tabs:h-[46px]">
              <TabsTrigger
                value="signin"
                className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
              >
                Log in
              </TabsTrigger>
              <TabsTrigger
                value="signup"
                className="h-full rounded-full border-0 text-[13.5px] font-semibold text-muted-foreground after:hidden data-active:bg-white data-active:text-foreground"
              >
                Sign up
              </TabsTrigger>
            </TabsList>

            <TabsContent value={authTab} className="mt-5">
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
                {authTab === "signup" ? (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="display-name"
                      className="text-[13px] font-semibold text-foreground"
                    >
                      Display name{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </Label>
                    <Input
                      id="display-name"
                      type="text"
                      autoComplete="name"
                      maxLength={120}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                    />
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label
                    htmlFor="email"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="juan@example.com"
                    className="h-[46px] rounded-[14px] bg-background px-3.5 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="password"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        authTab === "signin"
                          ? "current-password"
                          : "new-password"
                      }
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        authTab === "signin"
                          ? "Your password"
                          : "At least 6 characters"
                      }
                      className="h-[46px] rounded-[14px] bg-background pl-3.5 pr-11 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="absolute right-1.5 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" aria-hidden="true" />
                      ) : (
                        <Eye className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {formError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-[14px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-sm text-[var(--status-danger-fg)]"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                ) : null}

                {formNotice ? (
                  <div
                    role="status"
                    className="rounded-[14px] border border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] px-3 py-2.5 text-sm text-[var(--status-paid-fg)]"
                  >
                    {formNotice}
                  </div>
                ) : null}

                <Button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 min-h-[50px] w-full rounded-full bg-primary text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] hover:bg-[var(--primary-hover)]"
                >
                  {submitting
                    ? authTab === "signin"
                      ? "Logging in…"
                      : "Signing up…"
                    : authTab === "signin"
                      ? "Log in"
                      : "Sign up"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          <p className="receipt-divider mt-5 pt-4 text-center text-[13.5px] text-muted-foreground">
            Just looking around?{" "}
            <Link
              href="/#live-demo"
              className="font-bold text-primary underline underline-offset-3 hover:opacity-85"
            >
              Try the live receipt
            </Link>
          </p>
        </div>
      ) : null}
    </div>
  );
}
