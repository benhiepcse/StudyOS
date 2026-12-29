import { applyGroups } from "@/modules/scheduling/groups";
import type { AvailabilityRule, SchedulingBlock, SchedulingInput, SchedulingItem, SchedulingResult } from "@/modules/scheduling/types";

// Thứ Hai 04/01/2027 là "hôm nay" của mọi ví dụ. Giờ viết theo UTC để đọc được ngay trong kết quả.
export const at = (time: string, day = 4) => `2027-01-${String(day).padStart(2, "0")}T${time}:00.000Z`;
export const span = (from: string, to: string, day = 4) => ({ startAt: at(from, day), endAt: at(to, day) });
export const everyDay = (localStart: string, localEnd: string, kind: AvailabilityRule["kind"] = "available"): AvailabilityRule[] =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart, localEnd, kind }));

export const item = (id: string, remainingMin: number | null, more: Partial<SchedulingItem> = {}): SchedulingItem =>
  ({ id, title: id, remainingMin, priority: "medium", dueAt: null, splittable: true, waitsFor: [], hubId: null, ...more });
export const block = (id: string, itemId: string, from: string, to: string, more: Partial<SchedulingBlock> & { day?: number } = {}): SchedulingBlock => {
  const { day, ...rest } = more;
  return { id, itemId, ...span(from, to, day), locked: false, version: 1, origin: "schedule", ...rest };
};

/** Hôm nay 08:00–12:00, chưa có gì. */
export const input = (more: Partial<SchedulingInput> = {}): SchedulingInput => ({
  now: at("08:00"), timezone: "UTC", window: { startAt: at("00:00"), endAt: at("00:00", 5) }, trigger: { kind: "optimize_today" },
  items: [], fixed: [], blocks: [], availability: { rules: everyDay("08:00", "12:00"), exceptions: [] },
  limits: { dailyCapMin: 240, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 }, ...more,
});

export const applied = (given: SchedulingInput, result: Pick<SchedulingResult, "groups">) => applyGroups(given.blocks, result.groups);
/** "A 04 10:00-11:00", xếp theo giờ. */
export const show = (blocks: SchedulingBlock[]) =>
  blocks.map((one) => `${one.startAt.slice(8, 10)} ${one.startAt.slice(11, 16)}-${one.endAt.slice(11, 16)} ${one.itemId}`).sort();
