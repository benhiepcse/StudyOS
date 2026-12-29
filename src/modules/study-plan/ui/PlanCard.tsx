import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { showMinutes } from "@/modules/calendar/plan";
import { dayLabel, localParts } from "@/shared/time/local";
import { Badge } from "@/shared/ui/Badge";
import { Progress } from "@/shared/ui/Progress";
import type { StudyPlanSummary } from "../domain";
import { rangeText } from "../view";

/** One plan in a list. Flat, on the glass around it. */
export function PlanCard({ plan, timezone, today }: { plan: StudyPlanSummary; timezone: string; today: string }) {
  const { id, title, subjectName, color, startDate, endDate, ended, lessons, learned, doneMin, plannedMin, behindMin, missed, nextAt } = plan;
  const next = nextAt && localParts(nextAt, timezone);
  return (
    <Link href={`/study-plans/${id}`} className="flat-button grid h-full content-start gap-3 rounded-2xl bg-(--flat-chip) p-4">
      <span className="grid gap-1 text-[0.8125rem] text-(--text-2)">
        <span className="text-[0.9375rem] leading-5 font-semibold wrap-anywhere text-foreground">{title}</span>
        <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: `var(--mod-${color})` }} /><span className="truncate">{subjectName}</span><span className="shrink-0 tabular-nums">· {rangeText(startDate, endDate)}</span></span>
      </span>
      <Progress label={`Đã học ${learned}/${lessons} bài`} value={doneMin} max={Math.max(plannedMin, 1)} valueText={`${showMinutes(doneMin)} trên ${showMinutes(plannedMin)}`} color={`var(--mod-${color})`} />
      <span className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
        {ended ? <Badge tone={learned === lessons ? "completed" : "progress"}>Đã kết thúc</Badge> : (behindMin > 0 || missed > 0) && <Badge tone="warning" icon={TriangleAlert}>Cần xếp lại</Badge>}
        {next && <span className="tabular-nums">Phiên tới: {dayLabel(next.date, today)}, {next.time}</span>}
      </span>
    </Link>
  );
}
