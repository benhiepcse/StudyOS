"use client";

import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { DateField } from "@/shared/ui/DateField";
import { usePerson } from "@/shared/ui/shell/Shell";
import { TimeField } from "@/shared/ui/TimeField";
import type { When } from "../eventForm";

export interface WhenFieldsProps {
  value: When;
  problems: Record<string, string | undefined>;
  onChange: (value: When) => void;
  disabled?: boolean;
}

/** When something starts and ends. The end has a day of its own only when it is not the same one. */
export function WhenFields({ value: { start, end }, problems, onChange, disabled }: WhenFieldsProps) {
  const { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  // Both every time, so that a complaint about one of them goes when the other is corrected.
  const set = (change: Partial<When>) => onChange({ start, end, ...change });
  return (
    <>
      <DateField label="Ngày" {...{ today, weekStart, disabled }} value={start.date} error={problems["start.date"] ?? problems.start} onValueChange={(date) => set({ start: { ...start, date } })} />
      <div className="grid grid-cols-2 items-start gap-3">
        <TimeField label="Bắt đầu" disabled={disabled} value={start.time} error={problems["start.time"]} onValueChange={(time) => set({ start: { ...start, time } })} />
        <TimeField label="Kết thúc" disabled={disabled} value={end.time} error={problems["end.time"] ?? problems.end} onValueChange={(time) => set({ end: { ...end, time } })} />
      </div>
      <DateField label="Ngày kết thúc" hint="Để trống nếu kết thúc trong cùng ngày." {...{ today, weekStart, disabled }} value={end.date} error={problems["end.date"]} onValueChange={(date) => set({ end: { ...end, date } })} />
    </>
  );
}
