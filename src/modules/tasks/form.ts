import { localParts } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import type { TaskDTO, TaskPriority } from "./domain";

/** "No subject" in the list of subjects: a Select cannot hold an empty value. */
export const NONE = "none";

/** What the form holds: texts, as they are typed. */
export interface TaskValues {
  title: string; description: string; subjectId: string; priority: TaskPriority; due: { date: string; time: string };
  estimatedMin: string; remainingMin: string; progressPct: string; splitAllowed: boolean;
}

export function readTask(task: TaskDTO | null, timezone: string, subjectId?: string): TaskValues {
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    title: task?.title ?? "", description: task?.description ?? "", subjectId: (task ? task.subjectId : subjectId) ?? NONE, priority: task?.priority ?? "medium",
    due: task?.dueAt ? localParts(task.dueAt, timezone) : { date: "", time: "" },
    estimatedMin: text(task?.estimatedMin), remainingMin: text(task?.remainingMin), progressPct: text(task?.progressPct ?? 0), splitAllowed: task?.splitAllowed ?? true,
  };
}

export const whole = (text: string) => /^\d{1,6}$/.test(text.trim());
/** What can be told before sending. The limits are the server's to check. */
export function taskProblems({ title, due, estimatedMin, remainingMin, progressPct }: TaskValues, isNew = false) {
  return {
    title: title.trim() ? undefined : "Nhập tên task.",
    "due.date": dateProblem(due.date) ?? (due.time && !due.date ? "Chọn ngày cho giờ này, hoặc bỏ giờ." : undefined),
    "due.time": timeProblem(due.time),
    estimatedMin: !estimatedMin.trim() || whole(estimatedMin) ? undefined : "Nhập số phút, ví dụ 90.",
    remainingMin: isNew || !estimatedMin.trim() || whole(remainingMin) ? undefined : "Nhập số phút còn lại, ví dụ 45.",
    progressPct: whole(progressPct) ? undefined : "Nhập một số từ 0 đến 100.",
  };
}

/** The changed fields as the API wants them. The server turns the date and the time into an instant. */
export function taskInput(changed: Partial<TaskValues>, values: TaskValues, isNew: boolean): Record<string, unknown> {
  const { due, subjectId, estimatedMin, remainingMin, progressPct, ...plain } = changed;
  const input: Record<string, unknown> = { ...plain };
  if (subjectId !== undefined) input.subjectId = subjectId === NONE ? null : subjectId;
  if (due) input.due = due.date ? { date: due.date, ...(due.time && { time: due.time }) } : null;
  if (estimatedMin !== undefined) input.estimatedMin = estimatedMin.trim() ? Number(estimatedMin) : null;
  if (isNew) return input;
  // With a new estimate the number that the person saw is sent along, or the server would work it out on its own.
  if ((estimatedMin !== undefined || remainingMin !== undefined) && values.estimatedMin.trim()) input.remainingMin = Number(values.remainingMin);
  if (progressPct !== undefined) input.progressPct = Number(progressPct);
  return input;
}
