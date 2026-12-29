import { useId, type ReactNode } from "react";
import { Card } from "@/shared/ui/Card";
import { cn } from "@/shared/ui/utils";

/** One glass card of the overview, with its title. `side` is at the end of the title's line. */
export function Part({ title, side, guide, children }: { title: string; /** `data-guide-id` */ guide?: string; side?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <Card data-guide-id={guide} aria-labelledby={id}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={id} className="min-w-0 text-[1.0625rem] leading-6 font-bold wrap-anywhere">{title}</h2>
        {side}
      </div>
      {children}
    </Card>
  );
}

/** Scrolls inside its card when it is long: a body of glass that grows with a list of fifty people is slow to draw. */
export function LongList({ label, long, className, children }: { label: string; long: boolean; className?: string; children: ReactNode }) {
  return <div {...(long && { role: "region", "aria-label": label, tabIndex: 0 })} className={cn(long && "-mx-2 max-h-[420px] overflow-y-auto overscroll-contain rounded-xl px-2 -outline-offset-2", className)}>{children}</div>;
}
