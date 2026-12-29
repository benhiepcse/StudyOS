import { WEEKDAY_NAMES, localParts, showDate, weekdayOf } from "@/shared/time/local";
import { Card } from "@/shared/ui/Card";
import { cn } from "@/shared/ui/utils";
import { usePerson } from "@/shared/ui/shell/Shell";
import type { DashboardDTO } from "../service";

const greeting = (hour: number) => (hour < 11 ? "Chào buổi sáng" : hour < 13 ? "Chào buổi trưa" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối");
const RADIUS = 42, LENGTH = 2 * Math.PI * RADIUS;

/** Who is here, what today holds, and how much of this week is done. */
export function Welcome({ data: { today, schedule, week }, now, className }: { data: DashboardDTO; now: number; className?: string }) {
  const { name, timezone } = usePerson(), { date, time } = localParts(now, timezone);
  const left = today.total - today.done;
  const plans = [left > 0 && `${left} việc đến hạn`, schedule.length > 0 && `${schedule.length} mục trên lịch`].filter(Boolean).join(" và ");
  return (
    <Card aria-labelledby="welcome" className={cn("hero", className)}>
      <div className="flex h-full items-center justify-between gap-4">
        <div className="min-w-0">
          <span className="text-[0.8125rem] text-(--text-2)">{WEEKDAY_NAMES[weekdayOf(date)]}, {showDate(date)}</span>
          <h2 id="welcome" className="text-xl leading-7 font-extrabold tracking-[-.025em] wrap-anywhere md:text-[1.75rem] md:leading-9">{greeting(Number(time.slice(0, 2)))}, {name}</h2>
          <span className="mt-1 block text-sm text-(--text-2)">{plans ? `Hôm nay bạn còn ${plans}.` : "Hôm nay bạn không có việc nào phải làm."}</span>
        </div>
        <div role="group" aria-label="Hoàn thành tuần" className="grid shrink-0 justify-items-center gap-1 text-center">
          <div className="relative grid size-28 place-items-center">
            <svg aria-hidden viewBox="0 0 100 100" className="ring-chart absolute inset-0 -rotate-90" fill="none" strokeWidth="10">
              <defs><linearGradient id="week-arc" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--chart-1)" /><stop offset="1" stopColor="var(--chart-arc)" /></linearGradient></defs>
              <circle cx="50" cy="50" r={RADIUS} stroke="var(--chart-track)" />
              {!!week.rate && <circle cx="50" cy="50" r={RADIUS} stroke="url(#week-arc)" strokeLinecap="round" strokeDasharray={`${week.rate * LENGTH} ${LENGTH}`} />}
            </svg>
            <span className={week.rate === null ? "text-[0.8125rem] font-semibold" : "font-heading text-xl font-bold"}>{week.rate === null ? "Chưa có" : `${Math.round(week.rate * 100)}%`}</span>
          </div>
          <span className="text-[0.8125rem] text-(--text-2)">{week.rate === null ? "Tuần này" : `${week.done}/${week.total} task tuần này`}</span>
        </div>
      </div>
    </Card>
  );
}
