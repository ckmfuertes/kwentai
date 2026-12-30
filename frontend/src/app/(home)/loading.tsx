import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex flex-col bg-neutral-50"
    >
      {/* Hero skeleton */}
      <section className="px-5 pb-11 pt-12 text-center sm:pt-16">
        <div className="mx-auto flex max-w-[720px] flex-col items-center">
          <Skeleton className="h-11 w-[82%] max-w-[520px] rounded-xl bg-neutral-200/80 sm:h-14" />
          <Skeleton className="mt-7 h-[50px] w-40 rounded-full bg-neutral-200/80" />
        </div>
      </section>

      {/* S3 Step card skeleton */}
      <section className="mx-auto w-full max-w-[980px] px-4 pb-7 sm:px-5 sm:pb-8">
        <div className="grid gap-3.5 rounded-[20px] border border-neutral-200/80 bg-white px-5 py-4 md:grid-cols-3 md:gap-[18px] md:px-6 md:py-[18px]">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={
                i > 0
                  ? "flex items-center gap-3 border-t border-dashed border-neutral-200 pt-3.5 md:border-l md:border-t-0 md:pl-5 md:pt-0"
                  : "flex items-center gap-3"
              }
            >
              <Skeleton className="size-[30px] shrink-0 rounded-full bg-neutral-200/80" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-32 rounded-md bg-neutral-200/80" />
                <Skeleton className="h-3 w-44 rounded-md bg-neutral-200/60" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live demo 2-column skeleton (strictly white & gray) */}
      <section className="mx-auto w-full max-w-[1120px] px-4 pb-[72px] pt-2 sm:px-5">
        <div className="mb-4 flex gap-2">
          <Skeleton className="h-10 w-36 rounded-full bg-neutral-200/80" />
          <Skeleton className="h-10 w-32 rounded-full bg-neutral-200/60" />
          <Skeleton className="h-10 w-32 rounded-full bg-neutral-200/60" />
        </div>

        <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
          {/* Receipt card skeleton */}
          <div className="rounded-[22px] border border-neutral-200/80 bg-white p-5 sm:p-6">
            <Skeleton className="h-6 w-48 rounded-lg bg-neutral-200/80" />
            <Skeleton className="mt-2 h-3.5 w-32 rounded-md bg-neutral-200/60" />
            <div className="mt-4 flex gap-1.5">
              <Skeleton className="h-8 w-16 rounded-full bg-neutral-200/70" />
              <Skeleton className="h-8 w-16 rounded-full bg-neutral-100" />
              <Skeleton className="h-8 w-16 rounded-full bg-neutral-100" />
            </div>

            <div className="mt-5 divide-y divide-dashed divide-neutral-200 border-t border-dashed border-neutral-200">
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="py-4">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton className="h-4 w-44 rounded-md bg-neutral-200/80" />
                    <Skeleton className="h-4 w-20 rounded-md bg-neutral-200/80" />
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Skeleton className="h-9 w-20 rounded-full bg-neutral-100" />
                    <Skeleton className="h-9 w-20 rounded-full bg-neutral-100" />
                    <Skeleton className="h-9 w-20 rounded-full bg-neutral-100" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right summary column skeleton */}
          <div className="flex flex-col gap-3">
            <div className="rounded-[22px] border border-neutral-200/80 bg-white p-[22px]">
              <Skeleton className="h-3.5 w-20 rounded-md bg-neutral-200/70" />
              <Skeleton className="mt-3 h-9 w-40 rounded-lg bg-neutral-200/80" />
              <Skeleton className="mt-2.5 h-3.5 w-48 rounded-md bg-neutral-200/60" />
              <Skeleton className="mt-4 h-10 w-full rounded-[14px] bg-neutral-100" />
              <Skeleton className="mt-3 h-11 w-full rounded-full bg-neutral-200/70" />
            </div>
            {[0, 1, 2].map((card) => (
              <div
                key={card}
                className="flex items-center justify-between rounded-[20px] border border-neutral-200/80 bg-white px-4 py-3.5"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="size-[38px] rounded-full bg-neutral-200/70" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-20 rounded-md bg-neutral-200/80" />
                    <Skeleton className="h-3 w-28 rounded-md bg-neutral-200/60" />
                  </div>
                </div>
                <Skeleton className="h-5 w-16 rounded-md bg-neutral-200/80" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
