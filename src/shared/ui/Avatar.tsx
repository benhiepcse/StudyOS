import { cn } from "./utils";

/** The first letter of a person's given name, which comes last in Vietnamese. The name itself stands next to it or labels
    the control around it. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-[34px] shrink-0 place-items-center rounded-full bg-(--primary-tint) text-sm font-bold text-(--glass-accent-ink)", className)}>
      {[...(name.trim().split(/\s+/).at(-1) ?? "")][0]?.toUpperCase()}
    </span>
  );
}
