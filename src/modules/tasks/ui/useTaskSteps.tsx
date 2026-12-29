"use client";

import { CalendarCheck, CalendarDays, ChevronRight, FolderKanban, GraduationCap, Layers, Repeat, Route, Target, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { api } from "@/shared/http/client";
import { useEditForm } from "@/shared/http/useEditForm";
import { addDays, localParts, weekdayOf } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { Button } from "@/shared/ui/Button";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { FormNotes } from "@/shared/ui/FormNotes";
import { usePerson } from "@/shared/ui/shell/Shell";
import { TimeField } from "@/shared/ui/TimeField";
import { cn } from "@/shared/ui/utils";
import { WeekdayPicker } from "@/shared/ui/WeekdayPicker";
import type { TaskDTO } from "../domain";
import { firstDay, readTask, repeatTotal, said, taskInput, taskProblems, taskSummary, type TaskValues } from "../form";
import type { RepeatRule } from "../repeat";
import { TaskFields } from "./TaskFields";

/** `start`: the name and the kind. `when`: what only that kind asks. `big`: the plans, which have pages of their own. */
type Step = "start" | "when" | "big" | "finish";
type Kind = "once" | RepeatRule["kind"];

const KINDS: { kind: Kind | "big"; label: string; hint: string; icon: LucideIcon }[] = [
  { kind: "once", label: "Làm một lần", hint: "Có hạn hoặc chưa có hạn", icon: CalendarCheck },
  { kind: "daily", label: "Mỗi ngày", hint: "Hôm sau tự hiện lại", icon: Repeat },
  { kind: "weekly", label: "Cố định trong tuần", hint: "Vào những thứ bạn chọn", icon: CalendarDays },
  { kind: "big", label: "Việc lớn, cần chia nhỏ", hint: "Kế hoạch học, ôn thi, dự án, mục tiêu", icon: Layers },
];
const PLANS: { label: string; hint: string; icon: LucideIcon; href: string }[] = [
  { label: "Kế hoạch học", hint: "Xếp các bài của một môn vào lịch", icon: Route, href: "/study-plans/new" },
  { label: "Ôn thi", hint: "Học và ôn xong trước ngày thi", icon: GraduationCap, href: "/study-plans/new?template=exam" },
  { label: "Dự án cá nhân", hint: "Chia theo giai đoạn, làm dần", icon: FolderKanban, href: "/study-plans/new?template=project" },
  { label: "Mục tiêu dài hạn", hint: "Theo tuần, tháng hoặc năm", icon: Target, href: "/goals?new=1" },
];
const QUESTIONS: Record<Kind, string> = { once: "Hạn khi nào?", daily: "Mỗi ngày học bao lâu?", weekly: "Học vào những thứ nào?" };
const CHOICE = "flat-button flex min-h-14 w-full items-center gap-3 rounded-2xl bg-(--flat-chip) px-3.5 py-2 text-left text-sm";
/** Minutes of one session. */
const LENGTHS = [[30, "30 phút"], [60, "1 giờ"], [90, "1 giờ 30"], [120, "2 giờ"]] as const;
const CHIP = "flat-button control-edge relative h-9 rounded-full bg-(--flat-chip) text-[0.8125rem] font-medium pointer-coarse:h-11", CHIP_ON = "bg-primary font-semibold text-primary-foreground after:hidden";
/** The step on which a field can be put right. */
const START = ["title"], WHEN = ["due", "due.date", "due.time", "repeat", "repeat.days", "repeat.until", "estimatedMin"];
const has = (problems: Record<string, string | undefined>, fields: string[]) => fields.some((field) => problems[field]);

const Choice = ({ icon: Icon, label, hint }: { icon: LucideIcon; label: string; hint: string }) => (
  <><Icon aria-hidden className="size-5 shrink-0" /><span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-[0.8125rem] text-(--text-2)">{hint}</span></span><ChevronRight aria-hidden className="size-4 shrink-0 text-(--text-2)" /></>
);

/**
 * Adds a task in small steps: what it is, when, and the rest. A name is enough, so it can be saved from the first one.
 * Gives the parts of a Sheet, so that quick add can show them beside its form of a note.
 */
export function useTaskSteps({ open, subjectId, onClose, onSaved }: { open: boolean; subjectId?: string; onClose: () => void; /** `moved`: why the first session is on a later day than asked. */
  onSaved: (task: TaskDTO, moved?: string) => void }) {
  const id = useId(), { timezone, weekStart } = usePerson(), today = localParts(useNow(), timezone).date;
  const [step, setStep] = useState<Step>("start"), [back, setBack] = useState(false), [tried, setTried] = useState(false);
  const form = useEditForm<TaskDTO, TaskValues>({
    latest: null,
    read: () => readTask(null, timezone, subjectId),
    check: (values) => taskProblems(values, true, today),
    send: (_, values, opts) => api("POST", "/tasks", taskInput(values, values, true), opts),
  });
  const { values, set } = form, kind: Kind = values.repeat?.kind ?? "once";

  // Opened again it asks from the start, with what was typed still there.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setStep("start"); setBack(false); setTried(false); }
  }
  // An answer about a field of an earlier step leads back to it.
  const [seen, setSeen] = useState(form.problems);
  if (seen !== form.problems) {
    setSeen(form.problems);
    if (step === "finish" && has(form.problems, START)) { setBack(true); setStep("start"); }
    else if (step === "finish" && has(form.problems, WHEN)) { setBack(true); setStep("when"); }
  }

  const found = tried ? taskProblems(values, true, today) : {};
  const problems: Record<string, string | undefined> = { ...found, ...Object.fromEntries(Object.entries(form.problems).filter(([, text]) => text)) };

  const question = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  useEffect(() => {
    if (moved.current) question.current?.focus(); // the button that was pressed is gone
    moved.current = false;
  }, [step]);
  function go(to: Step, backwards = false) {
    moved.current = true;
    setBack(backwards);
    setTried(false);
    setStep(to);
  }
  /** False, and the field gets the focus, when one of these fields is not right yet. */
  function right(fields: string[]) {
    if (!has(taskProblems(values, true, today), fields)) return true;
    flushSync(() => setTried(true));
    form.formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    return false;
  }
  function pick(next: Kind | "big") {
    if (next === "big") return go("big");
    if (!right(START)) return;
    if (next !== kind) set({ repeat: next === "once" ? null : next === "daily" ? { kind: next } : { kind: next, days: [weekdayOf(today)] }, due: { date: next === "once" ? "" : today, time: "" }, ...(next !== "once" && !values.estimatedMin && { estimatedMin: "60" }) });
    go("when");
  }
  async function submit() {
    if (step === "big") return;
    if (step === "when") { if (right(WHEN)) go("finish"); return; }
    const result = await form.save();
    if (typeof result === "string") return;
    const wanted = firstDay(values), { dueAt } = result.saved, date = dueAt && localParts(dueAt, timezone).date;
    onSaved(result.saved, wanted && date && date > wanted ? `Đã đủ giờ học cho ${said(wanted, today)}, nên buổi đầu là ${said(date, today)}.` : undefined);
  }

  const heading = (text: string) => <h3 ref={question} tabIndex={-1} className="text-[0.9375rem] font-semibold outline-none">{text}</h3>;
  const time = <TimeField label="Giờ" value={values.due.time} error={problems["due.time"]} onValueChange={(time) => set({ due: { ...values.due, time } })} />;
  const { repeat } = values, total = repeatTotal(values);
  const lasting = () => repeat && <>
    <div>
      <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Mỗi buổi học</p>
      <div role="group" aria-label="Mỗi buổi học" className="grid grid-cols-4 gap-1.5">
        {LENGTHS.map(([minutes, label]) => <button key={minutes} type="button" aria-pressed={values.estimatedMin === String(minutes)} onClick={() => set({ estimatedMin: String(minutes) })} className={cn(CHIP, values.estimatedMin === String(minutes) && CHIP_ON)}>{label}</button>)}
      </div>
    </div>
    <Field label="Hoặc nhập số phút" inputMode="numeric" autoComplete="off" value={values.estimatedMin} error={problems.estimatedMin} onChange={(e) => set({ estimatedMin: e.target.value })} />
    <div className="grid grid-cols-2 items-start gap-3 max-sm:grid-cols-1">
      <DateField label="Ngày bắt đầu" today={today} weekStart={weekStart} value={values.due.date} error={problems["due.date"] ?? problems.due} onValueChange={(date) => set({ due: { date, time: "" } })} />
      <DateField label="Ngày kết thúc" today={today} weekStart={weekStart} value={repeat.until ?? ""} error={problems["repeat.until"]} onValueChange={(date) => set({ repeat: { ...repeat, until: date || undefined } })} />
    </div>
    <p className="-mt-2 text-[0.8125rem] text-(--text-2)">{total ? `${total}.` : "Bỏ trống ngày kết thúc thì lặp lại mãi."} Ngày nào đã đủ giờ học thì buổi này sang ngày khác.</p>
  </>;

  const steps: Record<Step, () => ReactNode> = {
    start: () => <>
      <Field data-first-focus label="Tên task" autoComplete="off" enterKeyHint="done" maxLength={200} placeholder="Ví dụ: Làm bài tập chương 5" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />
      {heading("Đây là loại việc gì?")}
      <ul className="-mt-2 grid gap-2">
        {KINDS.map((one) => <li key={one.kind}><button type="button" className={CHOICE} onClick={() => pick(one.kind)}><Choice {...one} /></button></li>)}
      </ul>
    </>,
    big: () => <>
      {heading("Bạn muốn làm gì?")}
      <ul className="-mt-1 grid gap-2">
        {PLANS.map((plan) => <li key={plan.href}><Link href={plan.href} className={CHOICE} onClick={onClose}><Choice {...plan} /></Link></li>)}
      </ul>
    </>,
    when: () => <>
      {heading(QUESTIONS[kind])}
      {kind === "once" && <>
        <div role="group" aria-label="Chọn nhanh hạn" className="grid grid-cols-3 gap-2">
          {[["Hôm nay", today], ["Ngày mai", addDays(today, 1)], ["Chưa có hạn", ""]].map(([label, date]) => {
            const on = values.due.date === date;
            return <button key={label} type="button" aria-pressed={on} onClick={() => set({ due: { date: date!, time: date ? values.due.time : "" } })}
              className={cn(CHIP, on && CHIP_ON)}>{label}</button>;
          })}
        </div>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <DateField label="Hạn" today={today} weekStart={weekStart} value={values.due.date} error={problems["due.date"] ?? problems.due} onValueChange={(date) => set({ due: { ...values.due, date } })} />
          {time}
        </div>
      </>}
      {repeat?.kind === "weekly" && <WeekdayPicker label="Các thứ trong tuần" weekStart={weekStart} value={repeat.days} error={problems.repeat ?? problems["repeat.days"]} onChange={(days) => set({ repeat: { ...repeat, days } })} />}
      {kind === "once" ? <p className="-mt-2 text-[0.8125rem] text-(--text-2)">Không chọn giờ thì hạn là 23:59.</p> : lasting()}
    </>,
    finish: () => <>
      <div className="rounded-2xl bg-(--flat-chip) px-3.5 py-3">
        <h3 ref={question} tabIndex={-1} className="line-clamp-2 text-[0.9375rem] font-semibold wrap-anywhere outline-none">{values.title.trim()}</h3>
        <p className="mt-0.5 text-sm text-(--text-2)">{taskSummary(values, today)}</p>
      </div>
      <p className="-mb-1 text-[0.8125rem] text-(--text-2)">Phần dưới không bắt buộc, điền sau cũng được.</p>
      <TaskFields task={null} details values={values} problems={problems} set={set} />
    </>,
  };

  return {
    saving: form.saving,
    atStart: step === "start",
    description: step === "start" ? "Gõ tên rồi chọn loại việc. Đang vội thì lưu luôn." : step === "finish" ? "Bước 3 trên 3" : step === "big" ? "Mỗi loại có trang riêng để lên kế hoạch." : "Bước 2 trên 3",
    body: (
      <form ref={form.formRef} id={id} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div key={step} data-back={back || undefined} className={cn("grid gap-4", (step !== "start" || back) && "form-step")}>{steps[step]()}</div>
        <div className="mt-4 empty:hidden"><FormNotes form={form} /></div>
      </form>
    ),
    footer: <>
      {step === "start"
        ? <Button disabled={form.saving} onClick={() => { form.reset(); onClose(); }}>Hủy</Button>
        : <Button disabled={form.saving} onClick={() => go(step === "finish" ? "when" : "start", true)}>Quay lại</Button>}
      {/* The second click of a double click on "Tiếp" must not save. */}
      {step !== "big" && <Button key={step} variant="primary" type="submit" form={id} loading={form.saving} onClick={(e) => { if (e.detail > 1) e.preventDefault(); }}>{step === "start" ? "Lưu luôn" : step === "when" ? "Tiếp" : "Lưu task"}</Button>}
    </>,
  };
}
