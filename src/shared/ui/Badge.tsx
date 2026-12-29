import { ArrowDown, CircleAlert, CircleCheck, CircleDashed, type LucideIcon, TriangleAlert } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

const TONES = { overdue: CircleAlert, warning: TriangleAlert, completed: CircleCheck, progress: CircleDashed, low: ArrowDown };
const PILL = "badge inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full bg-(--badge-fill) px-2 text-xs font-medium whitespace-nowrap text-foreground [&_svg]:size-3.5";

/** A status, always as an icon and a word. `icon` is for one that shares its tone with another. */
export function Badge({ tone, icon: Icon = TONES[tone], children }: { tone: keyof typeof TONES; icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className={PILL} style={{ "--tone": `var(--st-${tone})` } as CSSProperties}>
      <Icon aria-hidden style={{ color: `var(--st-${tone}-ink)` }} />
      {children}
    </span>
  );
}

/** A number on the corner of a positioned icon or button. `label` says what is counted. Nothing at zero. */
export function CountBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span data-badge="" className="pointer-events-none absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-xs leading-none font-bold text-destructive-foreground tabular-nums">
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">{count} {label}</span>
    </span>
  );
}
