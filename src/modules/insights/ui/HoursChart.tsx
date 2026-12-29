import { showMinutes } from "@/modules/calendar/plan";
import { showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { Tooltip } from "@/shared/ui/Tooltip";
import { cn } from "@/shared/ui/utils";
import type { InsightsDTO } from "../service";
import { hourMarks, markText } from "../text";

export const SERIES = [{ key: "studied", name: "Đã học", color: "var(--chart-3)" }, { key: "planned", name: "Đã xếp", color: "var(--chart-1)" }] as const;

/** Studied and planned hours of each day, side by side on one axis. The same numbers are in a table for screen readers. */
export function HoursChart({ days, today }: { days: InsightsDTO["days"]; today: string }) {
  const rows = days.map(({ date, studiedMin, classMin, blockMin }) => ({ date, studied: studiedMin, planned: classMin + blockMin, classMin, blockMin }));
  const marks = hourMarks(Math.max(...rows.flatMap(({ studied, planned }) => [studied, planned]))), top = marks.at(-1)!;
  return (
    <>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-(--text-2)">
        {SERIES.map(({ key, name, color }) => (
          <li key={key} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ backgroundColor: color }} />{name} <span className="font-semibold text-foreground">{showMinutes(rows.reduce((sum, row) => sum + row[key], 0))}</span></li>
        ))}
      </ul>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className="relative h-44 w-7 text-xs text-(--text-2) tabular-nums">
          {marks.map((mark) => <span key={mark} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(mark / top) * 100}%` }}>{markText(mark)}</span>)}
        </div>
        <div className="relative h-44">
          {marks.map((mark) => <span key={mark} aria-hidden className="absolute inset-x-0 h-px bg-(--grid-line)" style={{ bottom: `${(mark / top) * 100}%` }} />)}
          <ol aria-label="Biểu đồ giờ theo ngày" className="absolute inset-0 grid grid-cols-7">
            {rows.map((row) => {
              const label = `${WEEKDAY_NAMES[weekdayOf(row.date)]} ${showDate(row.date).slice(0, 5)}: đã học ${showMinutes(row.studied)}, đã xếp ${showMinutes(row.planned)}`;
              return (
                <li key={row.date} className="h-full">
                  <Tooltip label={label}>
                    <div role="img" aria-label={label} tabIndex={0} className="flex h-full items-end justify-center gap-0.5 rounded-lg hover:bg-(--flat-trough)">
                      {SERIES.map(({ key, color }) => <span key={key} data-bar={key} className="bar w-full max-w-6 rounded-t-lg max-md:max-w-3.5" style={{ height: `${(row[key] / top) * 100}%`, backgroundColor: color }} />)}
                    </div>
                  </Tooltip>
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        <div aria-hidden className="mt-1.5 grid grid-cols-7 items-center justify-items-center text-[0.8125rem] text-(--text-2)">
          {rows.map(({ date }) => <span key={date} className={cn(date === today && "rounded-full bg-primary px-2 py-0.5 font-bold text-primary-foreground")}>{WEEKDAYS[weekdayOf(date)]}</span>)}
        </div>
      </div>
      <table className="sr-only">
        <caption>Giờ theo ngày</caption>
        <thead><tr><th scope="col">Ngày</th><th scope="col">Đã học</th><th scope="col">Buổi học đã xếp</th><th scope="col">Phiên làm việc đã xếp</th></tr></thead>
        <tbody>
          {rows.map(({ date, studied, classMin, blockMin }) => <tr key={date}><th scope="row">{WEEKDAY_NAMES[weekdayOf(date)]} {showDate(date)}</th><td>{showMinutes(studied)}</td><td>{showMinutes(classMin)}</td><td>{showMinutes(blockMin)}</td></tr>)}
        </tbody>
      </table>
    </>
  );
}
