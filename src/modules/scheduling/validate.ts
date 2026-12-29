import { readScope } from "./scope";
import type { SchedulingBlock, SchedulingInput } from "./types";

// Kiểm lại một lịch trước khi đưa cho người dùng hay ghi vào database. Cố ý viết theo cách khác hẳn phần đặt chỗ
// (place.ts, arrange.ts, calendar.ts): giờ rảnh được hỏi bằng đồng hồ địa phương của từng phút, không dựng danh sách chỗ trống.
//
// Chỉ xét những gì lịch mới gây ra. Lỗi có sẵn ở các phiên không đổi (chẳng hạn người dùng bỏ chọn việc sửa nó) không
// làm lịch mới bị từ chối.

export type RuleCode =
  | "DUPLICATE_ID" | "BAD_INTERVAL" | "UNKNOWN_ITEM"
  /** Đụng tới phiên khóa, phiên đã bắt đầu, hoặc phiên ngoài phạm vi của nút được bấm. */
  | "LOCKED_CHANGED" | "STARTED_CHANGED" | "OUT_OF_SCOPE"
  /** Việc chưa có ước lượng, hoặc server đã báo là không xếp được. */
  | "NOT_PLACEABLE"
  | "PAST" | "OUT_OF_WINDOW" | "OFF_GRID" | "NOT_AVAILABLE" | "FIXED_CLASH" | "OVERLAP" | "NO_BREAK" | "DAILY_CAP"
  | "TOO_SHORT" | "TOO_LONG" | "SPLIT" | "TOO_MUCH" | "AFTER_DUE" | "DEPENDENCY";

/** `blockId` null: lỗi của cả một ngày hoặc cả một việc. */
export type Violation = { rule: RuleCode; blockId: string | null; itemId: string | null; date?: string };

const MINUTE = 60_000;
const at = Date.parse;
const minutes = (block: { startAt: string; endAt: string }) => (at(block.endAt) - at(block.startAt)) / MINUTE;

export function validate(input: SchedulingInput, blocks: SchedulingBlock[]): Violation[] {
  const { limits, timezone } = input;
  const now = at(input.now);
  const scope = readScope(input);
  const works = new Map(scope.works.map((work) => [work.item.id, work]));
  const violations: Violation[] = [];
  const report = (rule: RuleCode, block: SchedulingBlock | null, more: Partial<Violation> = {}) =>
    violations.push({ rule, blockId: block?.id ?? null, itemId: block?.itemId ?? null, ...more });

  const before = new Map(input.blocks.map((block) => [block.id, block]));
  const after = new Map(blocks.map((block) => [block.id, block]));
  const same = (a: SchedulingBlock, b: SchedulingBlock) => at(a.startAt) === at(b.startAt) && at(a.endAt) === at(b.endAt) && a.itemId === b.itemId;
  const isChanged = (block: SchedulingBlock) => { const old = before.get(block.id); return !old || !same(old, block); };
  const changed = blocks.filter(isChanged);

  const seen = new Set<string>();
  for (const block of blocks) {
    if (seen.has(block.id)) report("DUPLICATE_ID", block);
    seen.add(block.id);
  }
  for (const old of input.blocks) {
    const next = after.get(old.id);
    if (next && same(old, next) && next.locked === old.locked) continue;
    if (old.locked) report("LOCKED_CHANGED", old);
    else if (at(old.startAt) < now) report("STARTED_CHANGED", old);
    else if (!scope.movableIds.has(old.id)) report("OUT_OF_SCOPE", old);
  }

  // Hai phiên người dùng tự đặt sát nhau thì được để yên.
  const oldEnds = new Set(input.blocks.map((block) => at(block.endAt))), oldStarts = new Set(input.blocks.map((block) => at(block.startAt)));
  const needsBreak = (first: SchedulingBlock, second: SchedulingBlock) => !(oldEnds.has(at(first.endAt)) && oldStarts.has(at(second.startAt)));
  const longestSession = Math.max(limits.maxSessionMin, limits.minSessionMin);

  for (const block of changed) {
    const [start, end] = [at(block.startAt), at(block.endAt)];
    if (!(end > start)) { report("BAD_INTERVAL", block); continue; }
    const item = scope.items.get(block.itemId), work = works.get(block.itemId);
    if (!item) { report("UNKNOWN_ITEM", block); continue; }
    if (!work) { report("OUT_OF_SCOPE", block); continue; }
    if (item.remainingMin === null || item.cannotPlace) report("NOT_PLACEABLE", block);

    const old = before.get(block.id);
    const sameStart = old !== undefined && at(old.startAt) === start;
    const shortened = sameStart && end < at(old.endAt);
    if (start < now) report("PAST", block);
    if (!shortened && (start < scope.window.from * MINUTE || end > scope.spillTo * MINUTE)) report("OUT_OF_WINDOW", block);
    if (!sameStart && start % (5 * MINUTE) !== 0) report("OFF_GRID", block);
    // Cắt ngắn một phiên tự đặt tay thì nó vẫn được ở ngoài giờ rảnh.
    if (!isAvailable(input, start, end, shortened && old.origin === "manual")) report("NOT_AVAILABLE", block);
    if (input.fixed.some((item) => at(item.startAt) < end && start < at(item.endAt))) report("FIXED_CLASH", block);

    const others = blocks.filter((other) => other !== block);
    if (others.some((other) => at(other.startAt) < end && start < at(other.endAt))) report("OVERLAP", block);
    const pause = limits.breakMin * MINUTE;
    const tooClose = (other: SchedulingBlock) =>
      (at(other.startAt) >= end && at(other.startAt) - end < pause && needsBreak(block, other)) ||
      (at(other.endAt) <= start && start - at(other.endAt) < pause && needsBreak(other, block));
    if (others.some(tooClose)) report("NO_BREAK", block);

    if (minutes(block) < work.floor) report("TOO_SHORT", block);
    if (item.splittable && !shortened && minutes(block) > longestSession) report("TOO_LONG", block);
    if (item.dueAt !== null && at(item.dueAt) > now && end > at(item.dueAt)) report("AFTER_DUE", block);
  }

  checkDays();
  for (const id of new Set(changed.map((block) => block.itemId))) checkItem(id);
  return violations;

  function checkDays() {
    const dateOf = (time: number) => Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timezone).toPlainDate();
    const midnight = (date: Temporal.PlainDate) => date.toZonedDateTime(timezone).epochMilliseconds;
    const dates = new Map<string, Temporal.PlainDate>();
    for (const block of changed) {
      if (!(minutes(block) > 0)) continue;
      const last = dateOf(at(block.endAt) - 1);
      for (let date = dateOf(at(block.startAt)); Temporal.PlainDate.compare(date, last) <= 0; date = date.add({ days: 1 })) dates.set(String(date), date);
    }
    for (const [name, date] of dates) {
      const [from, to] = [midnight(date), midnight(date.add({ days: 1 }))];
      const used = blocks.reduce((sum, block) => sum + Math.max(0, Math.min(to, at(block.endAt)) - Math.max(from, at(block.startAt))) / MINUTE, 0);
      if (used > (date.dayOfWeek > 5 ? limits.weekendCapMin ?? limits.dailyCapMin : limits.dailyCapMin)) report("DAILY_CAP", null, { date: name });
    }
  }

  function checkItem(id: string) {
    const item = scope.items.get(id), work = works.get(id);
    if (!item || !work) return;
    const ahead = (list: SchedulingBlock[], itemId: string) => list.filter((block) => block.itemId === itemId && at(block.endAt) > now);
    // Phiên không khóa nằm sau hạn không giúp việc kịp hạn, nên không tính là đã xếp.
    const planned = (list: SchedulingBlock[], itemId: string) => {
      const due = scope.items.get(itemId)?.dueAt ?? null;
      return ahead(list, itemId).filter((block) => block.locked || at(block.startAt) < now || due === null || at(due) <= now || at(block.endAt) <= at(due))
        .reduce((sum, block) => sum + minutes(block), 0);
    };
    if (planned(blocks, id) > Math.max(item.remainingMin ?? 0, planned(input.blocks, id))) report("TOO_MUCH", null, { itemId: id });

    const mine = ahead(blocks, id), moved = mine.filter(isChanged);
    const loose = mine.filter((block) => !before.has(block.id) || scope.movableIds.has(block.id));
    const incomplete = moved.some((block) => !before.has(block.id) && minutes(block) < work.need);
    if (!item.splittable && (loose.length > 1 || incomplete)) report("SPLIT", null, { itemId: id });

    const firstMoved = Math.min(...moved.map((block) => at(block.startAt)));
    const lastMoved = Math.max(...moved.map((block) => at(block.endAt)));
    const waitsTooEarly = item.waitsFor.some((needed) => {
      const dep = scope.items.get(needed);
      if (!dep || dep.remainingMin === null || planned(blocks, needed) < dep.remainingMin) return true;
      return ahead(blocks, needed).some((block) => at(block.endAt) > firstMoved);
    });
    // Phiên không đổi của việc đang chờ việc này cũng phải ở sau.
    const followerTooEarly = input.items.some((other) => other.waitsFor.includes(id) &&
      ahead(blocks, other.id).some((block) => !isChanged(block) && at(block.startAt) >= now && at(block.startAt) < lastMoved));
    if (moved.length && (waitsTooEarly || followerTooEarly)) report("DEPENDENCY", null, { itemId: id });
  }
}

const wallMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Mọi phút của phiên đều là giờ rảnh, không phút nào là giờ nghỉ hay giờ bận. `chosenByHand`: chỉ cần tránh giờ bận hay nghỉ của riêng ngày đó. */
function isAvailable({ availability: { rules, exceptions }, timezone }: SchedulingInput, start: number, end: number, chosenByHand: boolean): boolean {
  if (exceptions.some((item) => item.kind !== "available" && at(item.startAt) < end && start < at(item.endAt))) return false;
  if (chosenByHand) return true;
  const extra = exceptions.filter((item) => item.kind === "available");
  const zoned = (time: number) => Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timezone);
  const first = zoned(start);
  const steady = first.offsetNanoseconds === zoned(end).offsetNanoseconds;
  const clock = first.hour * 60 + first.minute;
  for (let i = 0; start + i * MINUTE < end; i++) {
    const time = start + i * MINUTE;
    // Đổi múi giờ cho từng phút rất chậm; chỉ cần thiết khi đồng hồ đổi giờ ngay trong phiên.
    const local = steady ? { weekday: first.dayOfWeek + Math.floor((clock + i) / 1440), minute: (clock + i) % 1440 }
      : { weekday: zoned(time).dayOfWeek, minute: zoned(time).hour * 60 + zoned(time).minute };
    const covers = (kind: "available" | "break") => rules.some((rule) => rule.kind === kind && rule.weekday === local.weekday % 7 &&
      wallMinute(rule.localStart) <= local.minute && local.minute < (wallMinute(rule.localEnd) || 1440));
    if (covers("break")) return false;
    if (!covers("available") && !extra.some((item) => at(item.startAt) <= time && time < at(item.endAt))) return false;
  }
  return true;
}
