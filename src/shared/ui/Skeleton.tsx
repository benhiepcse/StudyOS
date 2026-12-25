import { cn } from "./utils";

/** The shape of content that is still loading. Size it with `className`, and put aria-busy on the region it fills. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("h-4 animate-pulse rounded-lg bg-(--skeleton) motion-reduce:animate-none", className)} />;
}
