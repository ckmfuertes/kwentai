"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { cn } from "cn";

export function AppHeader() {
  const pathname = usePathname();
  const isLogin = pathname?.startsWith("/login");

  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(11,79,68,0.08)] bg-background/88 backdrop-blur-md">
      <div className="mx-auto flex h-[62px] w-full max-w-[1120px] items-center justify-between gap-3 px-5">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1 text-[18px] font-bold tracking-[-0.025em] text-foreground transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <BrandMark />
          <span>KwentAI</span>
        </Link>

        <nav aria-label="Primary">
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
        </nav>
      </div>
    </header>
  );
}
