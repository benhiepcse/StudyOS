import { useId } from "react";
import { WEEKDAY_NAMES, WEEKDAYS } from "../time/local";
import { cn } from "./utils";

/** Some days of the week: 0 is Sunday. Flat chips that are on or off. */
export function WeekdayPicker({ label, hint, value, error, weekStart, onChange }: { label: string; hint?: string; value: number[]; error?: string; weekStart: number; onChange: (days: number[]) => void }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} aria-describedby={error || hint ? `${id}-help` : undefined}>
      <p id={id} className="mb-1.5 text-[0.8125rem] font-semibold">{label}</p>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((day) => {
          const on = value.includes(day);
          return (
            <button key={day} type="button" aria-pressed={on} aria-label={`${WEEKDAYS[day]}, ${WEEKDAY_NAMES[day]}`} onClick={() => onChange(on ? value.filter((one) => one !== day) : [...value, day])}
              className={cn("flat-button control-edge relative h-9 rounded-full bg-(--flat-chip) text-sm font-medium -outline-offset-2 pointer-coarse:h-11", on && "bg-primary font-semibold text-primary-foreground after:hidden")}>
              {WEEKDAYS[day]}
            </button>
          );
        })}
      </div>
      {(error || hint) && <p id={`${id}-help`} role={error ? "alert" : undefined} className={cn("mt-1.5 text-[0.8125rem]", error ? "font-medium text-(--glass-danger-ink)" : "text-(--text-2)")}>{error ?? hint}</p>}
    </div>
  );
}
