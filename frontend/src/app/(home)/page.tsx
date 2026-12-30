import { HomeAuthRedirect } from "@/components/home-auth-redirect";
import { LiveDemoStage } from "@/components/live-demo-stage";

const STEPS = [
  {
    number: "1",
    title: "Snap or enter items",
    detail: "Upload a receipt or type lines quickly.",
  },
  {
    number: "2",
    title: "Tap who shared what",
    detail: "Split evenly or adjust item counts.",
  },
  {
    number: "3",
    title: "Copy & mark paid",
    detail: "Send to your chat channels.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="flex flex-col">
      <HomeAuthRedirect />

      {/* Luminous Hero: E1 headline only + single primary CTA */}
      <section className="luminous-hero-wash px-5 pb-11 pt-12 text-center sm:pt-16">
        <div className="mx-auto max-w-[720px]">
          <h1 className="text-balance text-[2.15rem] font-bold leading-[1.06] tracking-[-0.032em] text-foreground sm:text-[3.6rem]">
            Split dinner, skip the math.
          </h1>
          <div className="mt-7 flex justify-center">
            <a
              href="#live-demo"
              className="inline-flex min-h-[50px] items-center justify-center rounded-full bg-primary px-7 text-[15px] font-semibold text-primary-foreground shadow-[0_12px_24px_-12px_rgba(0,0,0,0.28)] transition-all duration-150 hover:-translate-y-px hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Try it below ↓
            </a>
          </div>
        </div>
      </section>

      {/* S3 Step Card */}
      <section
        aria-label="How KwentAI works"
        className="mx-auto w-full max-w-[980px] px-4 pb-7 sm:px-5 sm:pb-8"
      >
        <ol className="shadow-card grid gap-3.5 rounded-[20px] border border-border bg-card px-5 py-4 md:grid-cols-3 md:gap-[18px] md:px-6 md:py-[18px]">
          {STEPS.map((step, index) => (
            <li
              key={step.number}
              className={
                index > 0
                  ? "flex items-center gap-3 border-t border-dashed border-[var(--receipt-rule)] pt-3.5 md:border-l md:border-t-0 md:pl-5 md:pt-0"
                  : "flex items-center gap-3"
              }
            >
              <span
                className="inline-flex size-[30px] shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-accent-foreground"
                aria-hidden="true"
              >
                {step.number}
              </span>
              <div className="min-w-0">
                <strong className="block text-sm font-semibold leading-tight text-foreground">
                  {step.title}
                </strong>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">
                  {step.detail}
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Live Interactive Receipt Stage */}
      <LiveDemoStage />
    </div>
  );
}
