import { cn } from "./utils";

/** A hairline between rows of a glass body, inset from its edges. Decoration only. */
export function Separator({ className }: { className?: string }) {
  return <div aria-hidden className={cn("mx-3 h-px bg-(--separator)", className)} />;
}
