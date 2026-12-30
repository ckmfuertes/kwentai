import { Skeleton } from "@/components/ui/skeleton";

export default function SharedBillLoading() {
  return (
    <div
      role="status"
      aria-label="Loading shared bill"
      className="mx-auto w-full max-w-[540px] px-4 py-8 sm:px-5"
    >
      <div className="mb-5 space-y-2">
        <Skeleton className="h-7 w-56 rounded-lg bg-neutral-200/80" />
        <Skeleton className="h-4 w-40 rounded-md bg-neutral-200/60" />
      </div>

      <div className="space-y-3">
        <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
          <Skeleton className="h-4 w-20 rounded-md bg-neutral-200/70" />
          <Skeleton className="mt-3 h-10 w-44 rounded-lg bg-neutral-200/80" />
          <Skeleton className="mt-4 h-11 w-full rounded-full bg-neutral-100" />
        </div>
        {[1, 2, 3].map((row) => (
          <div
            key={row}
            className="shadow-card rounded-[20px] border border-neutral-200/80 bg-white p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-full bg-neutral-200/70" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-28 rounded-md bg-neutral-200/80" />
                  <Skeleton className="h-3 w-36 rounded-md bg-neutral-200/60" />
                </div>
              </div>
              <Skeleton className="h-5 w-20 rounded-md bg-neutral-200/80" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
