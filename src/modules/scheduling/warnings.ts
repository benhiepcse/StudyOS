import { capOn } from "./advice";
import { buildCalendar, eachDay } from "./calendar";
import { asSession, coveredMinutes, dayRoom, freeBefore, hasStarted } from "./scope";
import { isoOf, merge, minuteOf, subtract } from "./spans";
import { type Clash, MAX_WINDOW_DAYS, type SchedulingBlock, type SchedulingInput } from "./types";

export type WarningsInput = Omit<SchedulingInput, "trigger" | "window">;
export type ScheduleWarnings = {
  clashes: Clash[];
  overloadedDays: { date: string; minutes: number; capMin: number }[];
  /** Không đủ giờ trống trước hạn. Việc đã trễ không nằm ở đây. */
  atRisk: { itemId: string; missingMin: number }[];
};

/** Các phiên chưa kết thúc trùng với lịch cố định hoặc với phiên khác. */
export function findClashesIn(blocks: SchedulingBlock[], fixed: SchedulingInput["fixed"], now: number): Clash[] {
  const clashes: Clash[] = [];
  const ahead = blocks.map((block) => ({ block, from: minuteOf(block.startAt), to: minuteOf(block.endAt) }))
    .filter(({ to }) => to > now).sort((a, b) => a.from - b.from || (a.block.id < b.block.id ? -1 : 1));
  const busy = fixed.map((item) => ({ from: minuteOf(item.startAt), to: minuteOf(item.endAt) })).filter(({ to }) => to > now).sort((a, b) => a.from - b.from || a.to - b.to);
  ahead.forEach((one, i) => {
    const add = (other: { from: number; to: number }, blockId2: string | null) => {
      const from = Math.max(one.from, other.from), to = Math.min(one.to, other.to);
      if (from < to) clashes.push({ blockId: one.block.id, itemId: one.block.itemId, with: blockId2 === null ? "fixed" : "block", blockId2, startAt: isoOf(from), endAt: isoOf(to) });
    };
    for (const other of busy) add(other, null);
    for (const other of ahead.slice(i + 1)) add(other, other.block.id);
  });
  return clashes;
}

/** Cảnh báo SCH-06, tính trên 31 ngày tới. Hôm nay tính cả phần đã qua. */
export function scheduleWarnings(input: WarningsInput): ScheduleWarnings {
  const now = minuteOf(input.now), { limits } = input;
  const calendar = buildCalendar(input, { from: Math.floor(now), to: now + MAX_WINDOW_DAYS * 1440 }, Math.ceil(now));

  const used = calendar.days.map(() => 0);
  for (const block of input.blocks) eachDay(calendar.days, asSession(block), (i, minutes) => { used[i]! += minutes; });
  const overloadedDays = calendar.days.flatMap(({ date, weekday }, i) => (used[i]! > capOn(limits, weekday) ? [{ date, minutes: used[i]!, capMin: capOn(limits, weekday) }] : []));

  // Phiên còn dời được không tính là đã dùng giờ, giống cách engine đo thời gian dư.
  const held = input.blocks.filter((block) => block.locked || hasStarted(block, now));
  const sessions = held.map(asSession);
  const before = freeBefore(calendar, subtract(calendar.free, merge(sessions)), dayRoom(calendar, sessions, limits));
  const atRisk = input.items.flatMap((item) => {
    if (item.remainingMin === null || item.dueAt === null || minuteOf(item.dueAt) <= now) return [];
    const need = item.remainingMin - coveredMinutes(item, held.filter((block) => block.itemId === item.id), now);
    const missingMin = need - before(Math.floor(minuteOf(item.dueAt)));
    return need > 0 && missingMin > 0 ? [{ itemId: item.id, missingMin }] : [];
  });
  return { clashes: findClashesIn(input.blocks, input.fixed, now), overloadedDays, atRisk };
}
