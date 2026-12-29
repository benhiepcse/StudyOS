import { ChartColumn } from "lucide-react";
import { showMinutes } from "@/modules/calendar/plan";
import { WEEKDAYS, WEEKDAY_NAMES, localParts, showDate, weekdayOf } from "@/shared/time/local";
import { ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Tooltip } from "@/shared/ui/Tooltip";
import { cn } from "@/shared/ui/utils";
import type { DashboardDTO } from "../service";

const PARTS = [{ key: "blockMin", name: "Phiên làm việc", color: "var(--chart-1)" }, { key: "classMin", name: "Buổi học", color: "var(--chart-2)" }] as const;
const STUDIED = { key: "studiedMin", name: "Đã học thật", color: "var(--chart-3)" } as const;
const inHours = (minutes: number) => (minutes / 60).toLocaleString("vi", { maximumFractionDigits: 1 });

/** Each day of this week: what is planned on the calendar, stacked, and beside it what was really studied. */
export function WeekHours({ days, now }: { days: DashboardDTO["days"]; now: number }) {
  const today = localParts(now, usePerson().timezone).date;
  const totals = days.map(({ classMin, blockMin }) => classMin + blockMin), most = Math.max(...totals, ...days.map(({ studiedMin }) => studiedMin));
  return (
    <Card aria-labelledby="week-hours">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="week-hours" className="text-lg leading-7 font-bold">Giờ tuần này</h2>
        <ButtonLink href="/insights">Thống kê</ButtonLink>
      </div>
      {most === 0 ? <EmptyState icon={<ChartColumn />} title="Tuần này chưa có giờ nào" description="Buổi học, phiên làm việc trên lịch và giờ bấm đồng hồ sẽ hiện thành biểu đồ ở đây." /> : (
        <>
          <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-(--text-2)">
            {[...PARTS, STUDIED].map(({ key, name, color }) => (
              <li key={key} className="flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
                {name} <span className="font-semibold text-foreground">{showMinutes(days.reduce((sum, day) => sum + day[key], 0))}</span>
              </li>
            ))}
          </ul>
          <ol className="grid grid-cols-7">
            {days.map((day, i) => {
              const label = `${WEEKDAY_NAMES[weekdayOf(day.date)]} ${showDate(day.date).slice(0, 5)}: ${totals[i] ? PARTS.filter(({ key }) => day[key]).map(({ key, name }) => `${name.toLowerCase()} ${showMinutes(day[key])}`).join(", ") : "chưa xếp giờ"}${day.studiedMin ? `, đã học thật ${showMinutes(day.studiedMin)}` : ""}`;
              return (
                <li key={day.date}>
                  <Tooltip label={label}>
                    <div role="img" aria-label={label} tabIndex={0} className="chart-day grid justify-items-center rounded-xl pt-1 pb-1.5">
                      <div className="flex h-36 w-full items-end justify-center gap-0.5 border-b border-(--separator)">
                        {totals[i]! > 0 && <Column minutes={totals[i]!} parts={PARTS.filter(({ key }) => day[key]).map(({ key, color }) => ({ key, color, share: day[key] / most }))} />}
                        {day.studiedMin > 0 && <Column minutes={day.studiedMin} parts={[{ ...STUDIED, share: day.studiedMin / most }]} />}
                      </div>
                      <span className={cn("mt-1.5 text-[0.8125rem]", day.date === today ? "gel--accent rounded-full px-2 py-0.5 font-bold" : "text-(--text-2)")}>{WEEKDAYS[weekdayOf(day.date)]}</span>
                    </div>
                  </Tooltip>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-xs text-(--text-2)">Số trên cột là số giờ.</p>
        </>
      )}
    </Card>
  );
}

/** One bar with its hours on top. Its parts are stacked; the first one is the end of the bar. */
function Column({ minutes, parts }: { minutes: number; parts: { key: string; color: string; share: number }[] }) {
  return (
    <span className="flex h-full w-full max-w-6 flex-col items-center justify-end gap-0.5 max-md:max-w-4">
      <span className="text-xs font-semibold tabular-nums">{inHours(minutes)}</span>
      {parts.map(({ key, color, share }, at) => <span key={key} className={cn("bar w-full", at === 0 && "rounded-t-lg")} style={{ height: `${share * 80}%`, backgroundColor: color }} />)}
    </span>
  );
}
