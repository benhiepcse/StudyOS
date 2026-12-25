import { whole } from "@/modules/tasks/form";
import type { TaskPriority } from "@/modules/tasks/domain";
import { addDays, daysBetween, localParts } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import { plannedDays } from "./calendar-view";
import type { HubTaskDTO } from "./domain";
import { BACKLOG } from "./plan";

/** Những gì form giữ: chữ, đúng như đã gõ. `sprint` chỉ dùng khi tạo, `blockedReason` chỉ dùng khi sửa. */
export interface HubTaskValues {
  title: string; description: string; priority: TaskPriority; due: { date: string; time: string };
  /** Form chỉ hỏi ngày; giờ đang có được giữ. Rỗng cả hai là không có. */
  planned: { start: { date: string; time: string }; end: { date: string; time: string } };
  estimatedMin: string; points: string; assignees: { userId: string; isPrimary: boolean }[]; sprint: string; blockedReason: string;
}

export function readHubTask(task: HubTaskDTO | null, timezone: string, sprint = BACKLOG): HubTaskValues {
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    title: task?.title ?? "", description: task?.description ?? "", priority: task?.priority ?? "medium",
    due: task?.dueAt ? localParts(task.dueAt, timezone) : { date: "", time: "" },
    planned: readPlanned(task, timezone),
    estimatedMin: text(task?.estimatedMin), points: text(task?.points),
    assignees: task?.assignees.map(({ userId, isPrimary }) => ({ userId, isPrimary })) ?? [],
    sprint: task ? task.sprintId ?? BACKLOG : sprint, blockedReason: task?.blockedReason ?? "",
  };
}

function readPlanned(task: HubTaskDTO | null, timezone: string): HubTaskValues["planned"] {
  if (!task?.plannedStartAt || !task.plannedEndAt) return { start: { date: "", time: "" }, end: { date: "", time: "" } };
  const { to } = plannedDays(task.plannedStartAt, task.plannedEndAt, timezone), end = localParts(task.plannedEndAt, timezone);
  return { start: localParts(task.plannedStartAt, timezone), end: end.date === to ? end : { date: to, time: "23:59" } };
}

/** Server nhận tối đa 744 giờ. */
const MAX_PLANNED_DAYS = 31;
function plannedProblems({ start, end }: HubTaskValues["planned"]) {
  const found = {
    "planned.start": dateProblem(start.date) ?? (end.date && !start.date ? "Chọn cả ngày bắt đầu, hoặc bỏ trống cả hai." : undefined),
    "planned.end": dateProblem(end.date) ?? (start.date && !end.date ? "Chọn cả ngày kết thúc, hoặc bỏ trống cả hai." : undefined),
  };
  if (start.date && end.date && !found["planned.start"] && !found["planned.end"]) {
    if (end.date < start.date) found["planned.end"] = "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
    else if (daysBetween(start.date, end.date) >= MAX_PLANNED_DAYS) found["planned.end"] = `Khoảng dự kiến dài tối đa ${MAX_PLANNED_DAYS} ngày.`;
  }
  return found;
}
/** Chưa có giờ, hoặc giờ cũ không còn hợp với ngày mới, thì là trọn các ngày đó. */
function plannedInput({ start, end }: HubTaskValues["planned"]) {
  if (!start.date || !end.date) return null;
  const from = { date: start.date, time: start.time || "00:00" }, to = { date: end.date, time: end.time || "23:59" };
  const fits = `${from.date} ${from.time}` < `${to.date} ${to.time}` && `${to.date} ${to.time}` <= `${addDays(from.date, MAX_PLANNED_DAYS)} ${from.time}`;
  return fits ? { start: from, end: to } : { start: { ...from, time: "00:00" }, end: { ...to, time: "23:59" } };
}

/** Lỗi thấy được trước khi gửi. Các giới hạn khác là việc của server. */
export const hubTaskProblems = ({ title, due, planned, estimatedMin, points }: HubTaskValues) => ({
  title: title.trim() ? undefined : "Nhập tên task.",
  "due.date": dateProblem(due.date) ?? (due.time && !due.date ? "Chọn ngày cho giờ này, hoặc bỏ giờ." : undefined),
  "due.time": timeProblem(due.time),
  ...plannedProblems(planned),
  estimatedMin: !estimatedMin.trim() || whole(estimatedMin) ? undefined : "Nhập số phút, ví dụ 90.",
  points: !points.trim() || (whole(points) && Number(points) <= 100) ? undefined : "Nhập một số từ 0 đến 100.",
});

/** Các ô đã đổi, theo dạng API nhận. */
export function hubTaskInput({ due, planned, estimatedMin, points, sprint, ...plain }: Partial<HubTaskValues>, isNew: boolean): Record<string, unknown> {
  const input: Record<string, unknown> = { ...plain };
  const number = (text: string) => (text.trim() ? Number(text) : null);
  if (due) input.due = due.date ? { date: due.date, ...(due.time && { time: due.time }) } : null;
  if (planned) input.planned = plannedInput(planned);
  if (estimatedMin !== undefined) input.estimatedMin = number(estimatedMin);
  if (points !== undefined) input.points = number(points);
  if (isNew) {
    delete input.blockedReason;
    input.sprintId = !sprint || sprint === BACKLOG ? null : sprint;
  }
  return input;
}
