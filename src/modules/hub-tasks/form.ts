import { whole } from "@/modules/tasks/form";
import type { TaskPriority } from "@/modules/tasks/domain";
import { localParts } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import type { HubTaskDTO } from "./domain";
import { BACKLOG } from "./plan";

/** Những gì form giữ: chữ, đúng như đã gõ. `sprint` chỉ dùng khi tạo, `blockedReason` chỉ dùng khi sửa. */
export interface HubTaskValues {
  title: string; description: string; priority: TaskPriority; due: { date: string; time: string };
  estimatedMin: string; points: string; assignees: { userId: string; isPrimary: boolean }[]; sprint: string; blockedReason: string;
}

export function readHubTask(task: HubTaskDTO | null, timezone: string, sprint = BACKLOG): HubTaskValues {
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  return {
    title: task?.title ?? "", description: task?.description ?? "", priority: task?.priority ?? "medium",
    due: task?.dueAt ? localParts(task.dueAt, timezone) : { date: "", time: "" },
    estimatedMin: text(task?.estimatedMin), points: text(task?.points),
    assignees: task?.assignees.map(({ userId, isPrimary }) => ({ userId, isPrimary })) ?? [],
    sprint: task ? task.sprintId ?? BACKLOG : sprint, blockedReason: task?.blockedReason ?? "",
  };
}

/** Lỗi thấy được trước khi gửi. Các giới hạn khác là việc của server. */
export const hubTaskProblems = ({ title, due, estimatedMin, points }: HubTaskValues) => ({
  title: title.trim() ? undefined : "Nhập tên task.",
  "due.date": dateProblem(due.date) ?? (due.time && !due.date ? "Chọn ngày cho giờ này, hoặc bỏ giờ." : undefined),
  "due.time": timeProblem(due.time),
  estimatedMin: !estimatedMin.trim() || whole(estimatedMin) ? undefined : "Nhập số phút, ví dụ 90.",
  points: !points.trim() || (whole(points) && Number(points) <= 100) ? undefined : "Nhập một số từ 0 đến 100.",
});

/** Các ô đã đổi, theo dạng API nhận. */
export function hubTaskInput({ due, estimatedMin, points, sprint, ...plain }: Partial<HubTaskValues>, isNew: boolean): Record<string, unknown> {
  const input: Record<string, unknown> = { ...plain };
  const number = (text: string) => (text.trim() ? Number(text) : null);
  if (due) input.due = due.date ? { date: due.date, ...(due.time && { time: due.time }) } : null;
  if (estimatedMin !== undefined) input.estimatedMin = number(estimatedMin);
  if (points !== undefined) input.points = number(points);
  if (isNew) {
    delete input.blockedReason;
    input.sprintId = !sprint || sprint === BACKLOG ? null : sprint;
  }
  return input;
}
