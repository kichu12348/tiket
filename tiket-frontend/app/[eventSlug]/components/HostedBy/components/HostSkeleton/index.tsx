import { Skeleton } from "@/components/ui/skeleton";

export default function HostSkeleton() {
  return (
    <div
      className="flex items-center gap-3"
      data-testid="event-hosts-skeleton"
      aria-hidden="true"
    >
      <Skeleton className="size-8 shrink-0 rounded-full bg-white/10" />
      <Skeleton className="h-3.5 w-32 rounded-md bg-white/10" />
    </div>
  );
}