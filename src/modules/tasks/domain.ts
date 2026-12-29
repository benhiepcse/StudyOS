import type { RepeatRule } from "./repeat";

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "completed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export type TaskDTO = {
  id: string;
  title: string;
  description: string | null;
  subjectId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  /** Thời điểm UTC dạng ISO. Hiển thị theo múi giờ trong hồ sơ, không theo thiết bị. */
  dueAt: string | null;
  /** `estimatedMin` và `remainingMin` cùng null hoặc cùng có. */
  estimatedMin: number | null;
  remainingMin: number | null;
  splitAllowed: boolean;
  /** Giữ nguyên khi task xong; giao diện hiện 100% dựa vào `status`. */
  progressPct: number;
  completedAt: string | null;
  /** Việc lặp lại luôn có hạn. Lần sau là một task khác, chỉ có sau khi lần này xong. */
  repeat: RepeatRule | null;
  checklist: { id: string; title: string; checked: boolean }[];
  version: number;
};

/**
 * Trả lời của lệnh chuyển trạng thái. `displacedBlocks`: khi mở lại, số phiên của task chưa có chỗ; còn lại là 0.
 * `next`: lần sau của việc lặp lại, vừa được tạo.
 */
export type TransitionDTO = TaskDTO & { displacedBlocks: number; next: { id: string; dueAt: string } | null };

/** Từ `completed` sang `todo` hoặc `in_progress` là mở lại; trạng thái thật sau đó do `reopenStatus` quyết định. */
const NEXT: Record<TaskStatus, readonly TaskStatus[]> = {
  todo: ["in_progress", "blocked", "completed"],
  in_progress: ["todo", "blocked", "completed"],
  blocked: ["todo", "in_progress", "completed"],
  completed: ["todo", "in_progress"],
};

export function transition(from: TaskStatus, to: TaskStatus): boolean {
  return NEXT[from].includes(to);
}

export function reopenStatus(progressPct: number): "todo" | "in_progress" {
  return progressPct > 0 ? "in_progress" : "todo";
}

/** Thời lượng còn lại sau khi đổi ước lượng (spec mục 3.2). */
export function remainingAfterEstimate(
  prev: { estimated: number | null; remaining: number | null },
  next: number | null,
): number | null {
  if (next === null || prev.estimated === null || prev.remaining === null) return next;
  return Math.max(0, prev.remaining + next - prev.estimated);
}

/** Cùng luật với bộ lọc `overdue` trong service.ts. Chỉ mượn kiểu của Temporal, nên chạy được cả ở trình duyệt chưa có nó. */
export function isOverdue(task: { dueAt: string | null; status: TaskStatus }, now: Temporal.Instant): boolean {
  return task.dueAt !== null && task.status !== "completed" && Date.parse(task.dueAt) < now.epochMilliseconds;
}
