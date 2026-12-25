import { Fragment, type ReactNode } from "react";
import { localParts } from "@/shared/time/local";
import { cn } from "@/shared/ui/utils";

export interface TimelineEntry { key: string; startAt: string; endAt: string; /** The colour of its dot. */ color: string; content: ReactNode }

/** What a day holds, from top to bottom in the order of the clock, with a line at the present moment. */
export function DayTimeline({ entries, now, timezone }: { entries: TimelineEntry[]; now: number; timezone: string }) {
  const sorted = [...entries].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const next = sorted.findIndex(({ startAt }) => Date.parse(startAt) > now);
  const mark = (
    <li className="col-span-2 flex items-center gap-2 py-1.5 text-xs font-bold text-(--glass-accent-ink)">
      <span className="tabular-nums">Bây giờ, {localParts(now, timezone).time}</span><span aria-hidden className="h-0.5 flex-1 rounded-full bg-primary" />
    </li>
  );
  return (
    <ol className="grid grid-cols-[14px_minmax(0,1fr)] gap-x-3">
      {sorted.map(({ key, endAt, color, content }, i) => (
        <Fragment key={key}>
          {i === next && mark}
          <li className={cn("col-span-2 grid grid-cols-subgrid", Date.parse(endAt) <= now && "timeline-past")}>
            <span aria-hidden className="flex flex-col items-center">
              <span className="mt-4 size-3.5 shrink-0 rounded-full border-[3px] border-(--on-module)" style={{ background: color }} />
              <span className="mt-1 w-0.5 flex-1 rounded-full bg-(--separator)" />
            </span>
            <div className="min-w-0 pb-2.5">{content}</div>
          </li>
        </Fragment>
      ))}
      {next === -1 && mark}
    </ol>
  );
}
