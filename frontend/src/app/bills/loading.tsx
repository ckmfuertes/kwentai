import { Skeleton } from "@/components/ui/skeleton";

export default function BillsLoading() {
  return (
    <div
      role="status"
      aria-label="Loading bills"
      className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-36 rounded-lg bg-neutral-200/80" />
          <Skeleton className="h-4 w-56 rounded-md bg-neutral-200/60" />
        </div>
        <Skeleton className="h-11 w-32 rounded-full bg-neutral-200/80" />
      </div>

      <div className="mt-6 space-y-3">
        {[1, 2, 3].map((row) => (
          <div
            key={row}
            className="shadow-card rounded-[20px] border border-neutral-200/80 bg-white p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-5 w-48 rounded-md bg-neutral-200/80" />
                <Skeleton className="h-3.5 w-36 rounded-md bg-neutral-200/60" />
              </div>
              <Skeleton className="h-6 w-24 rounded-md bg-neutral-200/80" />
            </div>
            <div className="mt-3 flex gap-2">
              <Skeleton className="h-6 w-20 rounded-full bg-neutral-100" />
              <Skeleton className="h-6 w-24 rounded-full bg-neutral-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
