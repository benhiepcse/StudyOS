import { addDays } from "@/shared/time/local";
import type { BurndownDayDTO } from "./domain";

// Hàm thuần: đọc nhật ký phạm vi của Sprint (sprint_scope_log) thành số liệu cuối mỗi ngày.

/** Một dòng nhật ký, theo thứ tự ghi. `date` là ngày của nó theo múi giờ của người xem. */
export type ScopeRow = { taskId: string; date: string; change: "added" | "removed" | "done" | "reopened"; points: number | null };
/** Mọi ngày theo múi giờ của người xem. `lastOn`: ngày cuối đã có số, là hôm nay hoặc ngày Sprint kết thúc. */
export type BurndownSpan = { startOn: string; endOn: string; createdOn: string; startedOn: string; lastOn: string };

const MAX_LATE = 366;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Mỗi ngày từ `startOn` đến `endOn` một dòng, là tình trạng lúc hết ngày; ngày cuối đã có số thì là lúc này. Sprint kéo quá `endOn`
 * thì có thêm các ngày trễ, để điểm cuối luôn là tình trạng thật; Sprint bị bỏ quên thì dừng sau MAX_LATE ngày.
 * Ngày chuẩn là ngày Sprint được bắt đầu, nằm trong khoảng của nó: đường lý tưởng đi từ số việc cuối ngày chuẩn về 0 ở `endOn`, và
 * chỉ những thay đổi sau ngày chuẩn mới là thêm hay rút giữa chừng.
 */
export function burndown(rows: ScopeRow[], { startOn, endOn, createdOn, startedOn, lastOn }: BurndownSpan): BurndownDayDTO[] {
  const base = startedOn < startOn ? startOn : startedOn > endOn ? endOn : startedOn;
  const held = new Map<string, { done: boolean; points: number | null }>();
  const days: Omit<BurndownDayDTO, "ideal">[] = [];
  let next = 0;
  let before = new Set<string>();
  const limit = addDays(endOn, MAX_LATE), until = lastOn <= endOn ? endOn : lastOn < limit ? lastOn : limit;
  for (let date = startOn; date <= until; date = addDays(date, 1)) {
    for (; next < rows.length && rows[next].date <= date; next++) {
      const { taskId, change, points } = rows[next];
      if (change === "removed") held.delete(taskId);
      else held.set(taskId, { done: change === "done", points });
    }
    const now = new Set(held.keys());
    const tasks = [...held.values()], pointed = tasks.filter(({ points }) => points !== null);
    const sum = (list: typeof tasks) => list.reduce((total, { points }) => total + points!, 0);
    days.push({
      date,
      actual: date < createdOn || date > lastOn ? null : {
        total: tasks.length,
        remaining: tasks.filter(({ done }) => !done).length,
        points: pointed.length ? { total: sum(pointed), remaining: sum(pointed.filter(({ done }) => !done)) } : null,
        unpointed: tasks.length - pointed.length,
        added: date > base ? now.difference(before).size : 0,
        removed: date > base ? before.difference(now).size : 0,
      },
    });
    before = now;
  }
  const first = days.findIndex(({ date }) => date === base), from = days[first]?.actual;
  const length = days.filter(({ date }) => date <= endOn).length;
  const left = (index: number) => Math.max(0, length - 1 - index) / (length - first);
  return days.map((day, index) => ({
    ...day,
    ideal: from?.total && index >= first ? { tasks: round(from.total * left(index)), points: from.points && round(from.points.total * left(index)) } : null,
  }));
}
