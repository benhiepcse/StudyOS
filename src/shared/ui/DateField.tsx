"use client";

import * as P from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, addMonths, MAX_DATE, MIN_DATE, monthWeeks, parseDate, showDate, WEEKDAY_NAMES, WEEKDAYS, weekdayOf } from "../time/local";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { TypedField, type TypedFieldProps } from "./TypedField";
import { cn } from "./utils";

const show = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? showDate(value) : value);
const PROBLEM = "Nhập ngày theo dạng 28/12/2026.";
/** What is wrong with the value of a DateField, for a form to check before it saves. Empty is fine. */
export const dateProblem = (value: string) => (value && !parseDate(show(value)) ? PROBLEM : undefined);

export interface DateFieldProps extends TypedFieldProps {
  /** Today in the time zone of the profile, not of the device. */
  today: string;
  /** From the profile: 0 is Sunday, 1 is Monday. */
  weekStart?: number;
}

/** A date, shown as 28/12/2026 in every browser. The value is "2026-12-28", or "" for none. */
export function DateField({ today, weekStart = 1, ...rest }: DateFieldProps) {
  const chosen = dateProblem(rest.value) ? "" : rest.value;
  return (
    <TypedField {...rest} parse={parseDate} show={show} placeholder="dd/mm/yyyy" problem={PROBLEM} open={`${rest.label}: mở lịch`} icon={<CalendarDays aria-hidden />}
      panel={<Month {...{ chosen, today, weekStart }} onPick={rest.onValueChange} />} />
  );
}

const spoken = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return `${WEEKDAY_NAMES[weekdayOf(date)]}, ${day} tháng ${month}, ${year}`;
};

/** One month as a grid: the arrow keys move by day and week, Page Up and Page Down by month, Home and End within the week. */
function Month({ chosen, today, weekStart, onPick }: { chosen: string; today: string; weekStart: number; onPick: (date: string) => void }) {
  const [at, setAt] = useState(chosen || today);
  const day = useRef<HTMLButtonElement>(null);
  const byKey = useRef(true); // when the panel opens as well: the focus starts on the day, not on the first button
  useLayoutEffect(() => {
    if (byKey.current) day.current!.focus();
    byKey.current = false;
  }, [at]);

  const move = (to: string) => setAt(to < MIN_DATE ? MIN_DATE : to > MAX_DATE ? MAX_DATE : to);
  const onKeyDown = (e: KeyboardEvent) => {
    const inWeek = (weekdayOf(at) - weekStart + 7) % 7;
    const to = {
      ArrowLeft: () => addDays(at, -1), ArrowRight: () => addDays(at, 1), ArrowUp: () => addDays(at, -7), ArrowDown: () => addDays(at, 7),
      PageUp: () => addMonths(at, -1), PageDown: () => addMonths(at, 1), Home: () => addDays(at, -inWeek), End: () => addDays(at, 6 - inWeek),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    byKey.current = true;
    move(to());
  };
  const [year, month] = at.split("-");
  return (
    <>
      <div className="flex items-center justify-between">
        <IconButton label="Tháng trước" onClick={() => move(addMonths(at, -1))}><ChevronLeft aria-hidden /></IconButton>
        <p aria-live="polite" className="text-sm font-semibold">Tháng {Number(month)}, {year}</p>
        <IconButton label="Tháng sau" onClick={() => move(addMonths(at, 1))}><ChevronRight aria-hidden /></IconButton>
      </div>
      <table role="grid" aria-label={`Tháng ${Number(month)}, ${year}`} className="w-full table-fixed text-center text-sm" onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((_, i) => (i + weekStart) % 7).map((weekday) => (
              <th key={weekday} scope="col" abbr={WEEKDAY_NAMES[weekday]} className="h-7 text-xs font-medium text-(--text-2)">{WEEKDAYS[weekday]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(at, weekStart).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => (
                <td key={date} aria-selected={date === chosen} className="p-0">
                  <P.Close asChild>
                    <button ref={date === at ? day : undefined} type="button" tabIndex={date === at ? 0 : -1} onClick={() => onPick(date)}
                      aria-label={spoken(date)} aria-current={date === today ? "date" : undefined}
                      disabled={date < MIN_DATE || date > MAX_DATE}
                      className={cn("h-8 w-full rounded-full tabular-nums -outline-offset-2 hover:bg-(--flat-chip) pointer-coarse:h-11",
                        date.slice(0, 7) !== at.slice(0, 7) && "text-(--text-2)",
                        date === today && "font-bold text-(--glass-accent-ink) underline underline-offset-4",
                        date === chosen && "bg-primary font-semibold text-primary-foreground hover:bg-primary")}>
                      {Number(date.slice(8))}
                    </button>
                  </P.Close>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-between">
        <P.Close asChild><Button onClick={() => onPick("")}>Bỏ ngày</Button></P.Close>
        <P.Close asChild><Button onClick={() => onPick(today)}>Hôm nay</Button></P.Close>
      </div>
    </>
  );
}
