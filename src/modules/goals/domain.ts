import type { TaskDTO } from "@/modules/tasks/domain";

export const GOAL_PERIODS = ["week", "month", "year"] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

/**
 * Vì sao task đứng trước task ngay sau nó: còn chưa xong, deadline sớm hơn (task không có deadline dùng deadline của mục
 * tiêu), ưu tiên cao hơn, hay chỉ vì được thêm trước. Null ở task cuối và ở task đã xong.
 */
export type OrderReason = "unfinished" | "due" | "priority" | "order" | null;

/** `version` là của task, để đánh dấu xong ngay từ mục tiêu. */
export type GoalTask = Pick<TaskDTO, "id" | "title" | "subjectId" | "priority" | "status" | "dueAt" | "version"> & { reason: OrderReason };

export type GoalDTO = {
  id: string;
  title: string;
  period: GoalPeriod;
  /** Ngày cuối cùng, theo múi giờ hồ sơ. */
  dueOn: string;
  /** Môn được chọn cả môn: gồm cả task thêm sau. */
  subjectIds: string[];
  /** Task được chọn riêng. `tasks` là tất cả, gồm cả task của các môn ở trên. */
  taskIds: string[];
  /** Chương, mục hoặc bài được chọn cả phần. */
  topicIds: string[];
  /** Tên của chúng, cùng thứ tự với `topicIds`. */
  topicNames: string[];
  done: number;
  /** Gồm cả các bài chưa có task, nên chương mới học một nửa không bị coi là xong. */
  total: number;
  /** Số bài chưa có task trong các phần được chọn. */
  lessonsLeft: number;
  /** Có ít nhất một task và mọi task đã xong. Luôn tính từ task, không được lưu. */
  finished: boolean;
  /** Đã qua ngày cuối mà chưa xong. */
  overdue: boolean;
  /** Rỗng trong danh sách khi mục tiêu đã xong. */
  tasks: GoalTask[];
  version: number;
};

const PRIORITY = { high: 0, medium: 1, low: 2 };

/** `tasks` phải theo thứ tự trong môn sẵn. `goalDue` là thời điểm deadline của mục tiêu. */
export function orderTasks<T extends Pick<TaskDTO, "dueAt" | "priority" | "status">>(
  tasks: T[], goalDue: string,
): (T & { reason: OrderReason })[] {
  const finished = (task: T) => Number(task.status === "completed");
  const due = (task: T) => Date.parse(task.dueAt ?? goalDue);
  const compare = (a: T, b: T): [number, OrderReason] => {
    if (finished(a) !== finished(b)) return [finished(a) - finished(b), "unfinished"];
    if (due(a) !== due(b)) return [due(a) - due(b), "due"];
    return [PRIORITY[a.priority] - PRIORITY[b.priority], a.priority === b.priority ? "order" : "priority"];
  };
  return [...tasks]
    .sort((a, b) => compare(a, b)[0])
    .map((task, i, sorted) => ({ ...task, reason: finished(task) || !sorted[i + 1] ? null : compare(task, sorted[i + 1])[1] }));
}
