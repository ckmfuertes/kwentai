import { Skeleton } from "@/components/ui/skeleton";

export default function NewBillLoading() {
  return (
    <div
      role="status"
      aria-label="Loading new bill"
      className="mx-auto w-full max-w-[720px] px-4 py-8 sm:px-5"
    >
      <Skeleton className="mb-5 h-9 w-24 rounded-full bg-neutral-200/70" />
      <div className="shadow-card flex flex-col items-center rounded-[22px] border border-neutral-200/80 bg-white px-6 py-12">
        <Skeleton className="size-14 rounded-full bg-neutral-200/80" />
        <Skeleton className="mt-4 h-7 w-44 rounded-lg bg-neutral-200/80" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full rounded-md bg-neutral-200/60" />
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Skeleton className="h-12 w-48 rounded-full bg-neutral-200/80" />
          <Skeleton className="h-12 w-36 rounded-full bg-neutral-100" />
        </div>
      </div>
    </div>
  );
}
