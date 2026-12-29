import { expect, test } from "vitest";
import { applyGroups } from "@/modules/scheduling/groups";
import { optionInput } from "@/modules/scheduling/options";
import { planSchedule } from "@/modules/scheduling/plan";
import type { ChangeGroup, SchedulingBlock, SchedulingInput, Trigger } from "@/modules/scheduling/types";
import { validate } from "@/modules/scheduling/validate";

// Lịch ngẫu nhiên có hạt giống. Các luật được viết lại ở đây, không dựa vào `validate`, để hai bên kiểm lẫn nhau.

const HOUR = 3_600_000, DAY = 24 * HOUR;

/** mulberry32: cùng hạt giống thì cùng dãy số. */
function random(seed: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return { int, chance: (p: number) => next() < p, pick: <T,>(list: readonly T[]) => list[int(0, list.length - 1)]! };
}

const iso = (ms: number) => new Date(ms).toISOString();
const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function randomInput(seed: number): SchedulingInput {
  const { int, chance, pick } = random(seed);
  const timezone = pick(["Asia/Ho_Chi_Minh", "UTC", "America/New_York", "Asia/Kathmandu"]);
  // 14/03 và 07/11/2027 là hai ngày đổi giờ ở New York.
  const today = Temporal.PlainDate.from(pick(["2027-01-04", "2027-03-13", "2027-11-06"]));
  const midnight = (offset: number) => today.add({ days: offset }).toZonedDateTime(timezone).epochMilliseconds;
  const now = midnight(0) + int(0, 20 * 60) * 60_000 + pick([0, 0, 17_000]);
  const hubs = ["h1", "h2"];
  const count = int(1, 14);
  const items = Array.from({ length: count }, (_, i) => ({
    id: `t${i}`, title: `t${i}`, remainingMin: chance(0.08) ? null : pick([0, 10, 20, 30, 45, 47, 60, 90, 100, 120, 200, 300]),
    priority: pick(["low", "medium", "high"] as const), dueAt: chance(0.3) ? null : iso(midnight(0) + int(-2 * 24, 10 * 24) * HOUR + int(0, 59) * 60_000),
    splittable: chance(0.75), hubId: chance(0.4) ? pick(hubs) : null,
    waitsFor: chance(0.2) ? [chance(0.1) ? "ngoài" : `t${int(0, count - 1)}`] : [], cannotPlace: chance(0.04) ? ("BLOCKED_BY_DEPENDENCY" as const) : null,
  }));
  const rules = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => {
    const from = int(0, 20) * 60, to = Math.min(1440, from + int(1, 8) * 60);
    return [
      ...(chance(0.85) ? [{ weekday, localStart: clock(from), localEnd: clock(to), kind: "available" as const }] : []),
      ...(chance(0.4) ? [{ weekday, localStart: "20:00", localEnd: "24:00", kind: "available" as const }, { weekday, localStart: "00:00", localEnd: "02:15", kind: "available" as const }] : []),
      ...(chance(0.4) ? [{ weekday, localStart: "12:00", localEnd: "13:05", kind: "break" as const }] : []),
    ];
  });
  // Một nửa số lịch dồn mọi thứ vào hai ngày đầu, để hôm nay thật sự chật.
  const reach = pick([2, 10]);
  const interval = (longest: number) => {
    const start = midnight(0) + int(-6 * 12, 12 * 24 * reach) * 300_000;
    return { startAt: iso(start), endAt: iso(start + int(1, longest) * 900_000) };
  };
  // Các phiên không chồng nhau, như database đã đảm bảo, nhưng có thể trùng lịch cố định, sau hạn hay ngoài giờ rảnh.
  const blocks: SchedulingBlock[] = [];
  for (let i = 0; i < int(0, 25); i++) {
    const time = interval(9);
    if (blocks.every((other) => other.endAt <= time.startAt || time.endAt <= other.startAt)) {
      blocks.push({ id: `b${i}`, itemId: chance(0.95) ? pick(items).id : "đã xong", ...time, locked: chance(0.2), version: int(1, 5), origin: pick(["manual", "schedule"] as const) });
    }
  }
  const days = pick([1, 7, 14]), first = chance(0.2) ? 1 : 0;
  const trigger: Trigger = pick<Trigger>([
    { kind: "optimize_today" }, { kind: "optimize_range" }, { kind: "balance_overdue" }, { kind: "balance_hub_workload", hubId: "h1" },
    ...(["today", "tomorrow", "asap"] as const).map((target) => ({ kind: "prioritize_task" as const, itemId: pick(items).id, target })),
  ]);
  return {
    now: iso(now), timezone, trigger, items, blocks, window: { startAt: iso(midnight(first)), endAt: iso(midnight(first + days)) },
    fixed: Array.from({ length: int(0, 15) }, () => interval(20)),
    availability: { rules, exceptions: Array.from({ length: int(0, 3) }, () => ({ ...interval(20), kind: pick(["available", "busy", "break"] as const) })) },
    limits: { dailyCapMin: pick([60, 120, 240, 600]), weekendCapMin: pick([undefined, 60, 180, 720]), minSessionMin: pick([15, 25, 45]), maxSessionMin: pick([45, 90, 120]), breakMin: pick([0, 5, 10]) },
  };
}

/** Các luật cứng, tính thẳng từ dữ liệu vào. Chỉ xét phiên mới hoặc đổi giờ. */
function broken(input: SchedulingInput, blocks: SchedulingBlock[]): string[] {
  const now = Date.parse(input.now), problems: string[] = [];
  const key = (block: SchedulingBlock) => `${block.itemId} ${Date.parse(block.startAt)} ${Date.parse(block.endAt)}`;
  const old = new Set(input.blocks.map(key));
  const items = new Map(input.items.map((item) => [item.id, item]));
  const perDay = new Map<string, number>(), touched = new Set<string>();
  const local = (ms: number) => Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(input.timezone);
  for (const block of blocks) {
    const start = Date.parse(block.startAt), end = Date.parse(block.endAt), fresh = !old.has(key(block));
    for (let from = start; from < end; ) {
      const day = local(from).toPlainDate(), to = Math.min(end, day.add({ days: 1 }).toZonedDateTime(input.timezone).epochMilliseconds);
      perDay.set(String(day), (perDay.get(String(day)) ?? 0) + (to - from) / 60_000);
      if (fresh) touched.add(String(day));
      from = to;
    }
    if (!fresh) continue;
    const due = items.get(block.itemId)!.dueAt;
    if (start < now) problems.push("trước bây giờ");
    if (due && Date.parse(due) > now && end > Date.parse(due)) problems.push("sau hạn");
    const hit = (other: { startAt: string; endAt: string }) => Date.parse(other.startAt) < end && start < Date.parse(other.endAt);
    if (blocks.some((other) => other !== block && hit(other))) problems.push("chồng phiên");
    if (input.fixed.some(hit)) problems.push("chồng lịch cố định");
    if (input.availability.exceptions.some((one) => one.kind !== "available" && hit(one))) problems.push("giờ bận");
  }
  const capOf = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() % 6 === 0 ? input.limits.weekendCapMin : undefined) ?? input.limits.dailyCapMin;
  for (const day of touched) if (perDay.get(day)! > capOf(day)) problems.push(`quá giới hạn ${day}`);
  for (const before of input.blocks) {
    const next = blocks.find((block) => block.id === before.id);
    if ((before.locked || Date.parse(before.startAt) < now) && (!next || key(next) !== key(before))) problems.push("đụng phiên khóa hoặc đã bắt đầu");
  }
  return problems;
}

/** Phút còn ở phía trước của một việc; phiên không khóa nằm sau hạn không tính. */
function planned(input: SchedulingInput, blocks: SchedulingBlock[], id: string): number {
  const now = Date.parse(input.now), due = input.items.find((item) => item.id === id)!.dueAt;
  return blocks.filter((block) => block.itemId === id && Date.parse(block.endAt) > now &&
    (block.locked || Date.parse(block.startAt) < now || !due || Date.parse(due) <= now || block.endAt <= due))
    .reduce((sum, block) => sum + (Date.parse(block.endAt) - Date.parse(block.startAt)) / 60_000, 0);
}

const SEEDS = Array.from({ length: 500 }, (_, i) => i + 1);

test("500 lịch ngẫu nhiên: không phạm luật, đủ phút, lặp lại được, chạy lại không đổi, chọn phần nào cũng hợp lệ", () => {
  const seen = { changes: 0, groups: 0, unfinished: 0, options: 0, unscheduled: 0, kinds: new Set<string>(), reasons: new Set<string>() };
  for (const seed of SEEDS) {
    const input = randomInput(seed), copy = structuredClone(input);
    const result = planSchedule(input);
    const label = `hạt giống ${seed} ${input.trigger.kind}`;
    expect(input, label).toEqual(copy);
    expect(planSchedule(copy), label).toEqual(result);
    expect(JSON.parse(JSON.stringify(result)), label).toEqual(result);

    const blocks = applyGroups(input.blocks, result.groups);
    expect(validate(input, blocks), label).toEqual([]);
    expect(broken(input, blocks), label).toEqual([]);

    const again = planSchedule({ ...input, blocks });
    // Cân bằng dừng sau 10 lần dời, nên khi còn dở thì lần bấm sau được phép làm tiếp.
    if (!result.limited.moreToBalance) {
      expect(again.groups, `${label}, chạy lại`).toEqual([]);
      expect(again.unscheduled, `${label}, chạy lại`).toEqual(result.unscheduled);
    }

    const choose = random(seed + 10_000);
    const subsets: ChangeGroup[][] = [...result.groups.map((group) => [group]), ...[1, 2, 3].map(() => result.groups.filter(() => choose.chance(0.5)))];
    for (const chosen of subsets) {
      const partly = applyGroups(input.blocks, chosen);
      expect(validate(input, partly), `${label}, nhóm ${chosen.map((group) => group.id)}`).toEqual([]);
      expect(broken(input, partly), `${label}, nhóm ${chosen.map((group) => group.id)}`).toEqual([]);
    }

    const { trigger } = input, now = Date.parse(input.now);
    const scoped = input.items.filter((item) => item.remainingMin !== null && (
      trigger.kind === "balance_overdue" ? item.dueAt !== null && Date.parse(item.dueAt) <= now
        : trigger.kind === "balance_hub_workload" ? item.hubId === trigger.hubId : trigger.kind !== "prioritize_task"));
    for (const item of scoped) {
      const missing = result.unscheduled.find((one) => one.itemId === item.id)?.missingMin ?? 0;
      const done = planned(input, blocks, item.id);
      if (missing > 0) expect(done + missing, `${label} ${item.id}`).toBe(item.remainingMin);
      else expect(done, `${label} ${item.id}`).toBeGreaterThanOrEqual(item.remainingMin!);
    }

    for (const option of result.options) {
      const wider = optionInput(input, option), chosen = applyGroups(input.blocks, option.groups);
      expect(validate(wider, chosen), `${label}, ${option.kind}`).toEqual([]);
      expect(broken(wider, chosen), `${label}, ${option.kind}`).toEqual([]);
      for (const group of option.groups) expect(validate(wider, applyGroups(input.blocks, [group])), `${label}, ${option.kind} ${group.id}`).toEqual([]);
      seen.kinds.add(option.kind);
    }
    seen.unfinished += Number(result.limited.moreToBalance);
    seen.groups += result.groups.length;
    seen.changes += result.groups.flatMap((group) => group.changes).length;
    seen.options += result.options.length;
    seen.unscheduled += result.unscheduled.length;
    for (const { reason } of result.unscheduled) seen.reasons.add(reason);
  }
  // Dữ liệu ngẫu nhiên phải chạm tới mọi nhánh, nếu không thì bài kiểm này không nói lên gì.
  expect([...seen.kinds].sort()).toEqual(["accept_shortfall", "defer_lower_priority", "extend_availability", "reduce_estimate", "split"]);
  expect([...seen.reasons].sort()).toEqual(["AFTER_DEADLINE", "BLOCKED_BY_DEPENDENCY", "DAILY_CAP", "NEEDS_ESTIMATE", "NO_FREE_TIME", "SESSION_TOO_SHORT"]);
  console.info("lịch ngẫu nhiên:", { ...seen, kinds: seen.kinds.size, reasons: seen.reasons.size });
}, 60_000);

test("500 việc trong 31 ngày", () => {
  const { int, chance, pick } = random(7);
  const start = Date.parse("2027-01-04T00:00:00Z"), at = (day: number, minute: number) => iso(start + day * DAY + minute * 60_000);
  const input: SchedulingInput = {
    now: at(0, 480), timezone: "America/New_York", window: { startAt: at(0, 300), endAt: at(31, 300) }, trigger: { kind: "optimize_range" },
    items: Array.from({ length: 500 }, (_, i) => ({
      id: `t${i}`, title: "", remainingMin: int(1, 12) * 15, priority: pick(["low", "medium", "high"] as const), dueAt: chance(0.2) ? null : at(int(0, 40), int(0, 1439)),
      splittable: chance(0.8), waitsFor: chance(0.1) && i ? [`t${int(0, i - 1)}`] : [], hubId: null,
    })),
    fixed: Array.from({ length: 31 * 3 }, (_, i) => ({ startAt: at(Math.floor(i / 3), 780 + (i % 3) * 200), endAt: at(Math.floor(i / 3), 870 + (i % 3) * 200) })),
    blocks: Array.from({ length: 62 }, (_, i) => ({ id: `b${i}`, itemId: `t${i * 3}`, startAt: at(Math.floor(i / 2), 1320 + (i % 2) * 60), endAt: at(Math.floor(i / 2), 1380 + (i % 2) * 60), locked: i % 7 === 0, version: 1, origin: "manual" as const })),
    availability: { rules: [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => ([["08:00", "11:30"], ["13:30", "17:00"], ["19:00", "22:00"]] as const).map(([localStart, localEnd]) => ({ weekday, localStart, localEnd, kind: "available" as const }))), exceptions: [] },
    limits: { dailyCapMin: 240, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 },
  };
  const timed = <T,>(work: () => T) => { const from = performance.now(); const value = work(); return { value, ms: Math.round(performance.now() - from) }; };
  const first = timed(() => planSchedule(input)), second = timed(() => planSchedule(input));
  const checked = timed(() => validate(input, applyGroups(input.blocks, first.value.groups)));
  console.info(`500 việc, 31 ngày: lần đầu ${first.ms} ms, lần hai ${second.ms} ms, validate ${checked.ms} ms, ${first.value.groups.flatMap((g) => g.changes).length} thay đổi`);
  expect(checked.value).toEqual([]);

  // Thiếu giờ thì engine xếp thử nhiều phương án, nên đây là trường hợp chậm nhất của một task.
  const items = input.items.map((item) => (item.id === "t0" ? { ...item, remainingMin: 3000, priority: "high" as const, dueAt: null, waitsFor: [] } : item));
  const options = timed(() => planSchedule({ ...input, items, window: { startAt: at(0, 300), endAt: at(14, 300) }, trigger: { kind: "prioritize_task", itemId: "t0", target: "asap" } }));
  console.info(`phương án cho một task trong 14 ngày: ${options.ms} ms`);
  expect(options.value.options.map(({ kind }) => kind)).toContain("defer_lower_priority");
  expect(options.ms).toBeLessThan(2000);

  // Lịch kín cả tháng: không tổ hợp nào đủ, nên mọi tổ hợp đều được thử.
  const full = Array.from({ length: 480 }, (_, i) => ({ id: `f${i}`, itemId: `t${i + 1}`, startAt: at(Math.floor(i / 16), 780 + (i % 16) * 30), endAt: at(Math.floor(i / 16), 810 + (i % 16) * 30), locked: false, version: 1, origin: "schedule" as const }));
  const packed = timed(() => planSchedule({
    ...input, items: items.map((item) => (item.id === "t0" ? item : { ...item, priority: "low" as const, remainingMin: 30, dueAt: null })), blocks: full, fixed: [],
    limits: { ...input.limits, dailyCapMin: 480, breakMin: 0 }, availability: { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "08:00", localEnd: "16:00", kind: "available" as const })), exceptions: [] },
    window: { startAt: at(0, 300), endAt: at(1, 300) }, trigger: { kind: "prioritize_task", itemId: "t0", target: "today" },
  }));
  console.info(`phương án khi lịch kín: ${packed.ms} ms`);
  expect(packed.value.options.map(({ kind }) => kind)).toEqual(["reduce_estimate", "accept_shortfall"]);
  expect(packed.ms).toBeLessThan(1000);
  // Mục tiêu là 200 ms; ngưỡng rộng hơn để máy chậm không làm test đỏ.
  expect(first.ms).toBeLessThan(1000);
});
