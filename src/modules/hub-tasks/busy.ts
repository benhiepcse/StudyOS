import { localParts } from "@/shared/time/local";
import type { HubTaskDTO } from "./domain";

/** Một ngày mà một thành viên đã chặn cả ngày, theo múi giờ của người đó. Không kèm lý do. */
export type BusyDayDTO = { userId: string; startAt: string; endAt: string };

/** Ai trong `users` bận vào lúc `due`, là ngày giờ địa phương của người xem. Không có giờ thì hạn là 23:59, như server hiểu. */
export function busyAt(busy: BusyDayDTO[], users: string[], due: { date: string; time: string }, timezone: string): string[] {
  if (!due.date) return [];
  const at = `${due.date} ${due.time || "23:59"}`, local = (instant: string) => { const { date, time } = localParts(instant, timezone); return `${date} ${time}`; };
  return users.filter((id) => busy.some(({ userId, startAt, endAt }) => userId === id && local(startAt) <= at && at < local(endAt)));
}

/** Người làm chưa xong phần mình mà bận đúng ngày hạn. Chỉ để cảnh báo: hạn vẫn được giữ. */
export function busyOnDue(task: HubTaskDTO, busy: BusyDayDTO[], timezone: string): string[] {
  if (!task.dueAt || task.status === "done") return [];
  return busyAt(busy, task.assignees.filter(({ done }) => !done).map(({ userId }) => userId), localParts(task.dueAt, timezone), timezone);
}
