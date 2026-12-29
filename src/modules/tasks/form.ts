import { dayLabel, daysBetween, localParts, minutesText, showDate, WEEKDAY_NAMES } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import type { TaskDTO, TaskPriority } from "./domain";
import { countDates, firstDate, sortDays, type RepeatRule } from "./repeat";

/** "No subject" in the list of subjects: a Select cannot hold an empty value. */
export const NONE = "none";

/** What the form holds: texts, as they are typed. */
export interface TaskValues {
  title: string; description: string; subjectId: string; priority: TaskPriority; due: { date: string; time: string };
  estimatedMin: string; remainingMin: string; progressPct: string; splitAllowed: boolean; repeat: RepeatRule | null;
}

export function readTask(task: TaskDTO | null, timezone: string, subjectId?: string): TaskValues {
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    title: task?.title ?? "", description: task?.description ?? "", subjectId: (task ? task.subjectId : subjectId) ?? NONE, priority: task?.priority ?? "medium",
    due: task?.dueAt ? localParts(task.dueAt, timezone) : { date: "", time: "" },
    estimatedMin: text(task?.estimatedMin), remainingMin: text(task?.remainingMin), progressPct: text(task?.progressPct ?? 0), splitAllowed: task?.splitAllowed ?? true, repeat: task?.repeat ?? null,
  };
}

export const whole = (text: string) => /^\d{1,6}$/.test(text.trim());
function untilProblem(rule: RepeatRule, start: string): string | undefined {
  if (!start || dateProblem(start)) return undefined;
  if (rule.until! < start) return "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
  return (rule.kind === "daily" || rule.days.length) && firstDate(rule, start) > rule.until! ? "Không có thứ nào đã chọn trong khoảng này." : undefined;
}
/** What can be told before sending. The limits are the server's to check. */
export function taskProblems({ title, due, estimatedMin, remainingMin, progressPct, repeat }: TaskValues, isNew = false, today = "") {
  return {
    title: title.trim() ? undefined : "Nhập tên task.",
    "due.date": dateProblem(due.date) ?? (due.time && !due.date ? "Chọn ngày cho giờ này, hoặc bỏ giờ." : undefined)
      ?? (isNew && repeat ? (!due.date ? "Chọn ngày bắt đầu." : today && due.date < today ? "Bắt đầu từ hôm nay trở đi." : undefined) : undefined),
    "repeat.until": repeat?.until ? dateProblem(repeat.until) ?? untilProblem(repeat, due.date) : undefined,
    repeat: repeat?.kind === "weekly" && !repeat.days.length ? "Chọn ít nhất một thứ." : undefined,
    "due.time": timeProblem(due.time),
    estimatedMin: !estimatedMin.trim() || (whole(estimatedMin) && Number(estimatedMin) > 0) ? undefined : "Nhập số phút, ví dụ 90.",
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

/** The first day of a new task that repeats, before the server moves it past days that are full. */
export function firstDay({ due, repeat }: TaskValues): string | null {
  if (!repeat || !due.date || dateProblem(due.date) || (repeat.kind === "weekly" && !repeat.days.length)) return null;
  return firstDate(repeat, due.date);
}

/** A day inside a sentence: "hôm nay", but still "T5, 31/12". */
export const said = (date: string, today: string) => dayLabel(date, today).replace(/^(Hôm|Ngày)/, (word) => word.toLowerCase());

/** "9 buổi, tổng 18 giờ", once both days and the length are there. */
export function repeatTotal(values: TaskValues): string {
  const { repeat, estimatedMin } = values, first = firstDay(values);
  if (!repeat?.until || !first || dateProblem(repeat.until) || daysBetween(first, repeat.until) > 3660) return "";
  const count = countDates(repeat, first, repeat.until), minutes = Number(estimatedMin);
  return count ? `${count} buổi${whole(estimatedMin) && minutes ? `, tổng ${minutesText(count * minutes)}` : ""}` : "";
}

/** A new task in one sentence, to look at before saving. */
export function taskSummary(values: TaskValues, today: string): string {
  const { due, repeat, estimatedMin } = values;
  if (!repeat) return due.date ? `Làm một lần, hạn ${due.time || "23:59"} ${said(due.date, today)}.` : "Làm một lần, chưa có hạn.";
  const days = repeat.kind === "daily" || repeat.days.length === 7 ? "Mỗi ngày" : `${sortDays(repeat.days).map((day) => WEEKDAY_NAMES[day]).join(", ")} hằng tuần`;
  const first = firstDay(values), total = repeatTotal(values);
  return `${days}${estimatedMin.trim() ? `, mỗi buổi ${minutesText(Number(estimatedMin))}` : ""}${first ? `, từ ${said(first, today)}` : ""}${repeat.until ? ` đến ${showDate(repeat.until)}` : ""}.${total && ` ${total}.`}`;
}
