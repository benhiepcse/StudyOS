import { dayLabel, weekdayOf } from "@/shared/time/local";
import { DateField } from "@/shared/ui/DateField";
import { Select } from "@/shared/ui/Select";
import { WeekdayPicker } from "@/shared/ui/WeekdayPicker";
import { firstDate, nextDate, type RepeatRule } from "../repeat";

const KINDS = [{ value: "none", label: "Không lặp lại" }, { value: "daily", label: "Mỗi ngày" }, { value: "weekly", label: "Theo thứ trong tuần" }];

/** Whether a task comes back once it is done, and when. */
export function RepeatFields({ value, due, today, weekStart, error, untilError, onChange }: { value: RepeatRule | null; due: string; today: string; weekStart: number; error?: string; untilError?: string; onChange: (rule: RepeatRule | null) => void }) {
  const ready = value && (value.kind === "daily" || value.days.length > 0), real = /^\d{4}-\d\d-\d\d$/.test(due);
  const first = ready ? (real ? due : firstDate(value, today)) : null;
  return (
    <div className="grid gap-3">
      <Select label="Lặp lại" options={KINDS} value={value?.kind ?? "none"}
        onValueChange={(kind) => onChange(kind === "none" ? null : kind === "daily" ? { kind, until: value?.until } : { kind: "weekly", until: value?.until, days: [weekdayOf(real ? due : today)] })} />
      {value?.kind === "weekly" && <WeekdayPicker label="Lặp lại vào" weekStart={weekStart} value={value.days} error={error} onChange={(days) => onChange({ ...value, days })} />}
      {value && <DateField label="Lặp lại đến" today={today} weekStart={weekStart} value={value.until ?? ""} error={untilError} onValueChange={(until) => onChange({ ...value, until: until || undefined })} />}
      {first && <p className="text-[0.8125rem] text-(--text-2)">Lần này: {dayLabel(first, today).toLowerCase()}. Xong thì lần sau hiện ra: {dayLabel(nextDate(value!, first, first), today).toLowerCase()}.</p>}
    </div>
  );
}
