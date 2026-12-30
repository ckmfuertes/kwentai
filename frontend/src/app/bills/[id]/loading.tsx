import { Skeleton } from "@/components/ui/skeleton";

export default function BillDetailLoading() {
  return (
    <div
      role="status"
      aria-label="Loading bill"
      className="mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-5"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <Skeleton className="h-10 w-24 rounded-full bg-neutral-200/70" />
        <Skeleton className="h-11 w-32 rounded-full bg-neutral-200/80" />
      </div>

      <div className="grid items-start gap-[22px] lg:grid-cols-[minmax(0,1.32fr)_minmax(320px,0.9fr)]">
        <div className="space-y-4">
          <Skeleton className="h-[46px] w-full rounded-full bg-neutral-200/70" />
          <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
            <Skeleton className="h-6 w-52 rounded-md bg-neutral-200/80" />
            <Skeleton className="mt-2 h-4 w-36 rounded-md bg-neutral-200/60" />
            <div className="mt-6 space-y-5">
              {[1, 2, 3].map((row) => (
                <div key={row} className="space-y-2.5 border-t border-neutral-100 pt-4">
                  <div className="flex justify-between gap-3">
                    <Skeleton className="h-5 w-44 rounded-md bg-neutral-200/80" />
                    <Skeleton className="h-5 w-20 rounded-md bg-neutral-200/80" />
                  </div>
                  <div className="flex gap-2">
                    <Skeleton className="h-9 w-20 rounded-full bg-neutral-100" />
                    <Skeleton className="h-9 w-20 rounded-full bg-neutral-100" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="shadow-card rounded-[22px] border border-neutral-200/80 bg-white p-6">
            <Skeleton className="h-4 w-20 rounded-md bg-neutral-200/70" />
            <Skeleton className="mt-3 h-10 w-40 rounded-lg bg-neutral-200/80" />
            <Skeleton className="mt-4 h-11 w-full rounded-full bg-neutral-100" />
          </div>
          {[1, 2].map((card) => (
            <div
              key={card}
              className="shadow-card rounded-[20px] border border-neutral-200/80 bg-white p-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-full bg-neutral-200/70" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-24 rounded-md bg-neutral-200/80" />
                    <Skeleton className="h-3 w-32 rounded-md bg-neutral-200/60" />
                  </div>
                </div>
                <Skeleton className="h-5 w-16 rounded-md bg-neutral-200/80" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
