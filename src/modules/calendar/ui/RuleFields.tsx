"use client";

import type { ReactNode } from "react";
import { WEEKDAY_NAMES } from "@/shared/time/local";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { TimeField } from "@/shared/ui/TimeField";
import { INTERVALS, type RuleValues } from "../eventForm";

export interface RuleFieldsProps {
  value: RuleValues;
  /** What is wrong with a field, by its name. */
  problem: (field: keyof RuleValues) => string | undefined;
  set: (change: Partial<RuleValues>) => void;
  /** The dates between which it repeats. */
  children?: ReactNode;
}

/** A session that comes back every week, or every few weeks. */
export function RuleFields({ value, problem, set, children }: RuleFieldsProps) {
  const { weekStart } = usePerson();
  return (
    <>
      <Select label="Thứ" placeholder="Chọn thứ" value={value.weekday} error={problem("weekday")} onValueChange={(weekday) => set({ weekday })}
        options={WEEKDAY_NAMES.map((_, i) => (i + weekStart) % 7).map((weekday) => ({ value: String(weekday), label: WEEKDAY_NAMES[weekday]! }))} />
      <div className="grid grid-cols-2 items-start gap-3">
        <TimeField label="Bắt đầu" value={value.localStart} error={problem("localStart")} onValueChange={(localStart) => set({ localStart })} />
        <TimeField label="Kết thúc" value={value.localEnd} error={problem("localEnd")} onValueChange={(localEnd) => set({ localEnd })} />
      </div>
      <Field label="Địa điểm" autoComplete="off" maxLength={200} placeholder="Ví dụ: A2-301" value={value.location} error={problem("location")} onChange={(e) => set({ location: e.target.value })} />
      <Select label="Lặp lại" value={value.intervalWeeks} error={problem("intervalWeeks")} onValueChange={(intervalWeeks) => set({ intervalWeeks })}
        options={INTERVALS.map((label, i) => ({ value: String(i + 1), label }))} />
      {children}
    </>
  );
}
