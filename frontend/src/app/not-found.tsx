import Link from "next/link";

export default function NotFound() {
  return (
    <div className="luminous-auth-wash flex min-h-[calc(100dvh-62px-76px)] items-center justify-center px-5 py-16">
      <div className="receipt-drop-shadow w-full max-w-[430px]">
        <section className="rounded-t-[22px] border border-b-0 border-border bg-card p-8 text-center">
          <span className="tabular-money inline-flex items-center rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground">
            404
          </span>
          <h1 className="mt-4 text-[26px] font-bold tracking-[-0.025em] text-foreground">
            We couldn&apos;t find that page.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
            The link may be outdated or the bill might have been moved. Head
            back home to split a receipt.
          </p>

          <div className="mt-7 flex flex-col gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-primary px-6 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] transition-colors hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Back to home
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Log in
            </Link>
          </div>
        </section>
        <div className="receipt-serrated" aria-hidden="true" />
      </div>
    </div>
  );
}
