"use client";

import { Check } from "lucide-react";
import type { ProfileDTO } from "@/modules/identity/service";
import { Button } from "@/shared/ui/Button";
import { FormNotes } from "@/shared/ui/FormNotes";
import { Switch } from "@/shared/ui/Switch";
import { TimeField, timeProblem } from "@/shared/ui/TimeField";
import { cn } from "@/shared/ui/utils";
import { useProfileForm } from "./useProfileForm";

type Reminders = ProfileDTO["reminders"];
interface Values { reminders: Reminders; quiet: boolean; from: string; to: string }

/** The marks that make sense for each. One that is on but not listed here is shown as well. */
const TYPES: { key: keyof Reminders; label: string; hint: string; marks: number[] }[] = [
  { key: "task", label: "Task đến hạn", hint: "Task của bạn và việc nhóm giao cho bạn.", marks: [30, 60, 120, 720, 1440, 2880, 10080] },
  { key: "exam", label: "Lịch thi", hint: "Kỳ thi trong lịch của bạn.", marks: [60, 120, 720, 1440, 4320, 10080] },
  { key: "meeting", label: "Buổi họp nhóm", hint: "Buổi họp mà bạn được mời.", marks: [5, 15, 30, 60, 1440] },
  { key: "session", label: "Phiên học đã xếp", hint: "Phiên làm việc trên lịch của bạn.", marks: [5, 10, 15, 30, 60] },
];
const markName = (min: number) => (min < 60 ? `${min} phút` : min < 1440 ? `${min / 60} giờ` : `${min / 1440} ngày`);

/** Which reminders come, how long before, and the hours without them. */
export function ReminderForm({ initial }: { initial: ProfileDTO }) {
  const { form, set, save, note } = useProfileForm<Values>({
    initial,
    read: ({ reminders, quietHours }) => ({ reminders, quiet: quietHours !== null, from: quietHours?.from ?? "22:00", to: quietHours?.to ?? "07:00" }),
    check: ({ reminders, quiet, from, to }) => ({
      ...Object.fromEntries(TYPES.map(({ key }) => [`reminders.${key}`, reminders[key].before.length ? undefined : "Chọn ít nhất một mốc."])),
      ...(quiet && {
        from: from ? timeProblem(from) : "Chọn giờ bắt đầu.",
        to: !to ? "Chọn giờ kết thúc." : timeProblem(to) ?? (from === to ? "Giờ kết thúc phải khác giờ bắt đầu." : undefined),
      }),
    }),
    body: ({ reminders, quiet, from, to }) => ({ reminders, quietHours: quiet ? { from, to } : null }),
  });
  const { reminders, quiet, from, to } = form.values;
  const change = (key: keyof Reminders, next: Partial<Reminders[keyof Reminders]>) => set({ reminders: { ...reminders, [key]: { ...reminders[key], ...next } } });
  return (
    <form ref={form.formRef} noValidate aria-label="Nhắc hạn" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {TYPES.map(({ key, label, hint, marks }) => {
        const { on, before } = reminders[key], problem = form.problems[`reminders.${key}`];
        return (
          <div key={key} className="grid gap-2.5 border-b border-(--separator) pb-4">
            <Switch label={<span className="font-semibold">{label}</span>} aria-label={label} hint={hint} checked={on} onCheckedChange={(on) => change(key, { on, before: before.length ? before : initial.reminders[key].before })} />
            {on && (
              <div role="group" aria-label={`Nhắc trước, ${label}`} aria-describedby={problem ? `${key}-problem` : undefined} className="flex flex-wrap gap-1.5">
                {[...new Set([...marks, ...before])].sort((a, b) => a - b).map((mark) => {
                  const chosen = before.includes(mark);
                  return (
                    <button key={mark} type="button" aria-pressed={chosen} aria-invalid={problem ? true : undefined}
                      onClick={() => change(key, { before: chosen ? before.filter((one) => one !== mark) : [...before, mark].sort((a, b) => a - b) })}
                      className={cn("flat-button glass--press inline-flex h-9 items-center gap-1 rounded-full px-3 text-[0.8125rem] font-semibold pointer-coarse:h-11 [&_svg]:size-3.5", chosen ? "bg-(--primary-tint) text-(--glass-accent-ink)" : "bg-(--flat-chip)")}>
                      {chosen && <Check aria-hidden />}{markName(mark)}
                    </button>
                  );
                })}
              </div>
            )}
            <p role="alert" id={`${key}-problem`} className="text-[0.8125rem] font-medium text-(--glass-danger-ink) empty:hidden">{problem}</p>
          </div>
        );
      })}
      <div className="grid gap-3">
        <Switch label={<span className="font-semibold">Giờ yên lặng</span>} aria-label="Giờ yên lặng" hint="Nhắc đợi tới hết giờ này, hoặc báo sớm hơn nếu hạn tới trước. Thi trong 2 giờ và họp trong 15 phút vẫn báo." checked={quiet} onCheckedChange={(quiet) => set({ quiet })} />
        {quiet && (
          <div className="grid grid-cols-2 items-start gap-3">
            <TimeField label="Từ" value={from} error={form.problems.from} onValueChange={(from) => set({ from, to })} />
            <TimeField label="Đến" value={to} error={form.problems.to} onValueChange={(to) => set({ from, to })} />
          </div>
        )}
      </div>
      <FormNotes form={form} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={form.saving}>Lưu nhắc hạn</Button>
        <p role="status" className="text-[0.8125rem] font-medium text-(--glass-success-ink)">{note}</p>
      </div>
    </form>
  );
}
