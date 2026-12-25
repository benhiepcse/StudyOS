import { addDays, localParts, parseTime } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import type { BlockDTO, UnscheduledItem } from "./domain";

/** Task của một phiên mới, trong một chữ: task nhóm có "hub:" đứng trước. */
export const taskValue = ({ source, id }: Pick<UnscheduledItem, "source" | "id">) => (source === "hub_task" ? `hub:${id}` : id);
export const taskInput = (value: string) => (value.startsWith("hub:") ? { hubTaskId: value.slice(4) } : { taskId: value });

/** Các ô của form phiên. Kết thúc không muộn hơn bắt đầu nghĩa là sang ngày hôm sau. */
export interface BlockValues { taskId: string; date: string; start: string; end: string; locked: boolean; place: boolean }

/** `place`: người dùng muốn phiên chưa có chỗ chiếm chỗ trở lại, dù giờ có đổi hay không. */
export function readBlock(block: BlockDTO | null, timezone: string, start?: Partial<BlockValues>): BlockValues {
  if (!block) return { taskId: "", date: "", start: "", end: "", locked: false, place: false, ...start };
  const from = localParts(block.startAt, timezone), to = localParts(block.endAt, timezone);
  return { taskId: block.taskId ?? block.hubTaskId ?? "", date: from.date, start: from.time, end: to.time, locked: block.locked, place: false };
}

const known = ({ start, end }: BlockValues) => [start, end].every((time) => parseTime(time) === time);
/** Chữ "14:30" so sánh được theo thứ tự. */
export const overnight = (values: BlockValues) => known(values) && values.end < values.start;

export function blockProblems(values: BlockValues) {
  const { taskId, date, start, end } = values;
  return {
    taskId: taskId ? undefined : "Chọn task.",
    date: date ? dateProblem(date) : "Chọn ngày.",
    start: start ? timeProblem(start) : "Chọn giờ bắt đầu.",
    end: !end ? "Chọn giờ kết thúc." : timeProblem(end) ?? (known(values) && start === end ? "Giờ kết thúc phải khác giờ bắt đầu." : undefined),
  };
}

/** Phiên kết thúc sau hạn. Cùng luật với `blockConflict` ở server: phút của hạn vẫn còn trong hạn. */
export function afterDue(values: BlockValues, dueAt: string | null | undefined, timezone: string): boolean {
  if (!dueAt || Object.values(blockProblems({ ...values, taskId: "-" })).some(Boolean)) return false;
  const at = ({ date, time }: { date: string; time: string }) => Date.parse(`${date}T${time}:00Z`);
  return at(blockTimes(values).end) > at(localParts(dueAt, timezone)) + 60_000;
}

export const blockTimes = (values: BlockValues) => ({
  start: { date: values.date, time: values.start },
  end: { date: overnight(values) ? addDays(values.date, 1) : values.date, time: values.end },
});
