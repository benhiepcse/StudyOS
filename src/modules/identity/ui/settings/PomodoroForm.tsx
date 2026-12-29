"use client";

import type { ProfileDTO } from "@/modules/identity/service";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { useProfileForm } from "./useProfileForm";

const FIELDS = [
  { key: "focusMin", label: "Học (phút)", min: 1, max: 120 }, { key: "breakMin", label: "Nghỉ (phút)", min: 1, max: 60 },
  { key: "rounds", label: "Số vòng", min: 2, max: 12 }, { key: "longBreakMin", label: "Nghỉ dài (phút)", min: 1, max: 60 },
] as const;
type Values = Record<(typeof FIELDS)[number]["key"], string>;
const each = <T,>(make: (field: (typeof FIELDS)[number]) => T) => Object.fromEntries(FIELDS.map((field) => [field.key, make(field)]));

/** The lengths of Pomodoro. A session that runs keeps the ones it began with. */
export function PomodoroForm({ initial }: { initial: ProfileDTO }) {
  const { form, set, save, note } = useProfileForm<Values>({
    initial,
    read: ({ pomodoro }) => each(({ key }) => String(pomodoro[key])) as Values,
    check: (values) => each(({ key, min, max }) => (/^\d+$/.test(values[key].trim()) && Number(values[key]) >= min && Number(values[key]) <= max ? undefined : `Nhập số từ ${min} đến ${max}.`)),
    body: (values) => ({ pomodoro: each(({ key }) => Number(values[key])) }),
  });
  return (
    <form ref={form.formRef} noValidate aria-label="Pomodoro" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="grid grid-cols-2 items-start gap-3">
        {FIELDS.map(({ key, label }) => <Field key={key} label={label} inputMode="numeric" autoComplete="off" value={form.values[key]} error={form.problems[key]} onChange={(e) => set({ [key]: e.target.value })} />)}
      </div>
      <p className="text-[0.8125rem] text-(--text-2)">Học đủ số vòng thì được nghỉ dài.</p>
      <FormNotes form={form} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={form.saving}>Lưu Pomodoro</Button>
        <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
      </div>
    </form>
  );
}
