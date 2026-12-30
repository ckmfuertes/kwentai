import { Skeleton } from "@/components/ui/skeleton";

export default function LoginLoading() {
  return (
    <div
      role="status"
      aria-label="Loading login"
      className="flex min-h-[calc(100dvh-62px-76px)] items-center justify-center bg-neutral-50 px-5 py-10 pb-16"
    >
      <div className="w-full max-w-[430px] rounded-[22px] border border-neutral-200/80 bg-white p-7">
        <Skeleton className="h-7 w-40 rounded-lg bg-neutral-200/80" />
        <Skeleton className="mt-2.5 h-4 w-64 rounded-md bg-neutral-200/60" />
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
    </div>
  );
}
