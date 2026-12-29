"use client";

import { useSubjects } from "@/modules/academic/queries";
import { localParts } from "@/shared/time/local";
import { useNow } from "@/shared/time/useNow";
import { DateField } from "@/shared/ui/DateField";
import { Field } from "@/shared/ui/Field";
import { Segmented } from "@/shared/ui/Segmented";
import { Select } from "@/shared/ui/Select";
import { usePerson } from "@/shared/ui/shell/Shell";
import { Switch } from "@/shared/ui/Switch";
import { Textarea } from "@/shared/ui/Textarea";
import { TimeField } from "@/shared/ui/TimeField";
import { remainingAfterEstimate, type TaskDTO } from "../domain";
import { RepeatFields } from "./RepeatFields";
import { NONE, whole, type TaskValues } from "../form";

const PRIORITIES = [{ value: "low" as const, label: "Thấp" }, { value: "medium" as const, label: "Vừa" }, { value: "high" as const, label: "Cao" }];

export interface TaskFieldsProps {
  /** Null for a new task, which has no progress and no remaining time yet. */
  task: TaskDTO | null;
  /** Without the name, the due date and the repeating, which the steps of a new task ask before. */
  details?: boolean;
  values: TaskValues;
  problems: Record<string, string | undefined>;
  set: (changes: Partial<TaskValues>) => void;
}

/** The fields of a task, for the last step of adding one and the page that edits one. */
export function TaskFields({ task, details, values, problems, set }: TaskFieldsProps) {
  const subjects = useSubjects().data ?? [];
  const { timezone, weekStart } = usePerson();
  const today = localParts(useNow(), timezone).date;

  function estimate(text: string) {
    if (!task) return set({ estimatedMin: text });
    const next = whole(text) ? remainingAfterEstimate({ estimated: task.estimatedMin, remaining: task.remainingMin }, Number(text)) : null;
    set({ estimatedMin: text, remainingMin: next === null ? "" : String(next) });
  }
  return (
    <>
      {!details && <Field label="Tên task" autoComplete="off" maxLength={200} placeholder="Ví dụ: Làm bài tập chương 5" value={values.title} error={problems.title} onChange={(e) => set({ title: e.target.value })} />}
      <Select label="Môn học" value={values.subjectId} error={problems.subjectId} onValueChange={(subjectId) => set({ subjectId })}
        options={[{ value: NONE, label: "Không thuộc môn nào" },
          ...subjects.filter(({ id, archivedAt }) => !archivedAt || id === values.subjectId).map(({ id, name }) => ({ value: id, label: name }))]} />
      {!details && <><div>
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <DateField label="Hạn" today={today} weekStart={weekStart} value={values.due.date} error={problems["due.date"] ?? problems.due} onValueChange={(date) => set({ due: { ...values.due, date } })} />
          <TimeField label="Giờ" value={values.due.time} error={problems["due.time"]} onValueChange={(time) => set({ due: { ...values.due, time } })} />
        </div>
        <p className="mt-1.5 text-[0.8125rem] text-(--text-2)">Không chọn giờ thì hạn là 23:59.</p>
      </div>
      <RepeatFields value={values.repeat} due={values.due.date} today={today} weekStart={weekStart} error={problems.repeat ?? problems["repeat.days"]} untilError={problems["repeat.until"]} onChange={(repeat) => set({ repeat })} /></>}
      <div>
        <p aria-hidden className="mb-1.5 text-[0.8125rem] font-semibold">Mức ưu tiên</p>
        <Segmented label="Mức ưu tiên" options={PRIORITIES} value={values.priority} onValueChange={(priority) => set({ priority })} />
      </div>
      <div className={task ? "grid grid-cols-2 items-start gap-3" : "empty:hidden"}>
        {!(details && values.repeat) && <Field label={values.repeat ? "Mỗi buổi (phút)" : "Ước lượng (phút)"} inputMode="numeric" autoComplete="off" placeholder="Ví dụ: 90" value={values.estimatedMin} error={problems.estimatedMin} onChange={(e) => estimate(e.target.value)} />}
        {task && <Field label="Còn lại (phút)" inputMode="numeric" autoComplete="off" disabled={!values.estimatedMin.trim()} value={values.remainingMin} error={problems.remainingMin} onChange={(e) => set({ remainingMin: e.target.value })} />}
      </div>
      {task && (
        <Field label="Tiến độ (%)" inputMode="numeric" autoComplete="off" value={values.progressPct} error={problems.progressPct}
          hint={task.status === "completed" ? "Task đã xong luôn hiện 100%. Số này trở lại khi bạn mở lại task." : undefined} onChange={(e) => set({ progressPct: e.target.value })} />
      )}
      <Switch label="Có thể chia thành nhiều phiên" checked={values.splitAllowed} onCheckedChange={(splitAllowed) => set({ splitAllowed })} />
      <Textarea label="Mô tả" maxLength={5000} value={values.description} error={problems.description} onChange={(e) => set({ description: e.target.value })} />
    </>
  );
}
