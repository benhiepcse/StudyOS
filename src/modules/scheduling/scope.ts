import { capOn, type DayCaps } from "./advice";
import { buildCalendar, type Calendar, dayIndex, eachDay, localDays } from "./calendar";
import { clip, merge, minuteOf, type Span, subtract, withinSpan } from "./spans";
import { MAX_ITEMS, MAX_WINDOW_DAYS, type SchedulingBlock, type SchedulingInput, type SchedulingItem } from "./types";

// Đọc dữ liệu vào: phiên nào đứng yên, mỗi việc còn thiếu bao nhiêu phút, việc nào gấp hơn. Chưa đặt chỗ gì ở đây.

/** `keptStart`, `keptEnd`: đầu đó đúng như lịch hiện tại. Hai phiên người dùng tự đặt sát nhau thì không bị bắt nghỉ giữa. */
export type Session = Span & { itemId: string; keptStart: boolean; keptEnd: boolean; manual: boolean };

/** Một việc trong phạm vi của nút được bấm. */
export type Work = {
  item: SchedulingItem;
  due: number | null;
  late: boolean;
  /** Số phút cần xếp, đã trừ phần nằm trong các phiên đứng yên. */
  need: number;
  /** Xếp hết `need` là việc đã xếp đủ. Sai với việc chỉ bị dời mà vốn còn thiếu phút: nó không được xếp thêm. */
  complete: boolean;
  /** Phiên không được ngắn hơn số này. */
  floor: number;
  /** Thời gian dư: phút trống trước hạn trừ phút cần. Không có hạn thì vô cực. */
  slack: number;
  movable: Session[];
};

export type Scope = {
  now: number;
  /** Phần của khoảng đã chọn chưa qua. Có thể rỗng. */
  window: Span;
  windowCut: number | null;
  /** Phần còn lại của task được ưu tiên có thể xếp tới đây; bằng `window.to` khi không có. */
  spillTo: number;
  calendar: Calendar;
  works: Work[];
  held: Session[];
  /** Các phiên được engine dời hay bỏ. */
  movableIds: Set<string>;
  items: Map<string, SchedulingItem>;
  droppedItems: number;
};

const PRIORITY = { high: 0, medium: 1, low: 2 };
export const priorityRank = (item: SchedulingItem) => PRIORITY[item.priority];

const sessions = new WeakMap<SchedulingBlock, Session>();
/** Nhớ lại kết quả: tìm phương án đọc cùng một lịch gần trăm lần, và đổi chữ ISO ra phút là phần chậm nhất. Không ai sửa nó tại chỗ. */
export function asSession(block: SchedulingBlock): Session {
  let session = sessions.get(block);
  if (!session) {
    session = { from: minuteOf(block.startAt), to: minuteOf(block.endAt), itemId: block.itemId, keptStart: true, keptEnd: true, manual: block.origin === "manual" };
    sessions.set(block, session);
  }
  return session;
}

const dueOf = (item: SchedulingItem) => (item.dueAt === null ? null : Math.floor(minuteOf(item.dueAt)));

/** Bắt đầu đúng bây giờ thì chưa tính là đang diễn ra. */
export const hasStarted = (block: SchedulingBlock, now: number) => asSession(block).from < now;

/**
 * Phút của việc đã nằm trong các phiên đứng yên, còn ở phía trước. Phiên không khóa mà nằm sau hạn thì không tính:
 * nó không giúp việc kịp hạn.
 */
export function coveredMinutes(item: SchedulingItem, held: SchedulingBlock[], now: number): number {
  const due = item.dueAt === null ? Infinity : minuteOf(item.dueAt);
  return held.reduce((sum, block) => {
    const end = minuteOf(block.endAt);
    const counts = end > now && (block.locked || hasStarted(block, now) || due <= now || end <= due);
    return counts ? sum + end - minuteOf(block.startAt) : sum;
  }, 0);
}

export function inScope(item: SchedulingItem, { trigger, now }: SchedulingInput): boolean {
  switch (trigger.kind) {
    case "optimize_today":
    case "optimize_range": return true;
    case "balance_overdue": return item.dueAt !== null && minuteOf(item.dueAt) <= minuteOf(now);
    case "balance_hub_workload": return item.hubId === trigger.hubId;
    case "prioritize_task": return item.id === trigger.itemId || !!trigger.alsoMove?.includes(item.id);
  }
}

/** Số phút trống trước một thời điểm, mỗi ngày không quá phần còn lại của giới hạn. `free` đã trừ các phiên đứng yên. */
export function freeBefore({ days }: Calendar, free: Span[], room: number[]): (minute: number) => number {
  const byDay = days.map(() => 0);
  for (const span of free) eachDay(days, span, (i, minutes) => { byDay[i]! += minutes; });
  const total = [0];
  days.forEach((_, i) => total.push(total[i]! + Math.min(byDay[i]!, room[i]!)));
  return (minute) => {
    if (minute <= days[0]!.from) return 0;
    if (minute >= days.at(-1)!.to) return total.at(-1)!;
    const i = dayIndex(days, minute);
    const today = clip(free, { from: days[i]!.from, to: minute }).reduce((sum, span) => sum + span.to - span.from, 0);
    return total[i]! + Math.min(today, room[i]!);
  };
}

/** Phần còn lại của giới hạn mỗi ngày sau các phiên đã cho. */
export function dayRoom({ days }: Calendar, sessions: Span[], caps: DayCaps): number[] {
  const room = days.map(({ weekday }) => capOn(caps, weekday));
  for (const session of sessions) eachDay(days, session, (i, minutes) => { room[i]! -= minutes; });
  return room.map((minutes) => Math.max(0, minutes));
}

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const compare = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1);

/** Gấp hơn đứng trước: ít thời gian dư, ưu tiên cao, hạn gần, rồi mã. */
export const byUrgency = (a: Work, b: Work) =>
  compare(a.slack, b.slack) || priorityRank(a.item) - priorityRank(b.item) ||
  compare(a.due ?? Infinity, b.due ?? Infinity) || byCode(a.item.id, b.item.id);

/** `shared` tránh tính lại giờ rảnh khi thử nhiều phương án trên cùng một lịch. */
export function readScope(input: SchedulingInput, shared?: Calendar): Scope {
  const { trigger, limits, timezone } = input;
  const now = minuteOf(input.now);
  const asked: Span = { from: minuteOf(input.window.startAt), to: minuteOf(input.window.endAt) };
  // Dựng 31 ngày địa phương tốn thời gian, mà khoảng tới 30 ngày thì chắc chắn không bị cắt.
  const longest = asked.to - asked.from <= (MAX_WINDOW_DAYS - 1) * 1440 ? asked.to
    : localDays({ from: asked.from, to: asked.from + (MAX_WINDOW_DAYS + 1) * 1440 }, timezone)[MAX_WINDOW_DAYS - 1]!.to;
  const from = Math.max(Math.ceil(now), asked.from);
  const window = { from, to: Math.max(from, Math.min(asked.to, longest)) };
  const spill = trigger.kind === "prioritize_task" && trigger.spillUntil ? minuteOf(trigger.spillUntil) : window.to;
  const spillTo = Math.max(window.to, spill);

  const horizon = { from: Math.floor(Math.min(now, asked.from)), to: Math.max(spillTo, now + MAX_WINDOW_DAYS * 1440) };
  const calendar = shared ?? buildCalendar(input, horizon, Math.ceil(now));

  const items = new Map(input.items.map((item) => [item.id, item]));
  const targetId = trigger.kind === "prioritize_task" ? trigger.itemId : null;
  const canMove = (block: SchedulingBlock) => {
    const item = items.get(block.itemId);
    if (!item || item.remainingMin === null || block.locked || !inScope(item, input) || hasStarted(block, now)) return false;
    if (item.id === targetId) return true;
    return withinSpan(asSession(block), { from: window.from, to: spillTo });
  };

  const measure = (stays: (block: SchedulingBlock) => boolean, scoped: SchedulingItem[]) => {
    const held = input.blocks.filter(stays);
    const sessions = held.map(asSession);
    const free = subtract(calendar.free, merge(sessions));
    const before = freeBefore(calendar, free, dayRoom(calendar, sessions, limits));
    const works = scoped.map((item) => workOf(item, input.blocks.filter((block) => block.itemId === item.id), stays, before));
    return { sessions, works };
  };
  const workOf = (item: SchedulingItem, own: SchedulingBlock[], stays: (block: SchedulingBlock) => boolean, before: (minute: number) => number): Work => {
    const due = dueOf(item), late = due !== null && due <= now;
    const movable = own.filter((block) => !stays(block)).map(asSession).sort((a, b) => a.from - b.from || a.to - b.to);
    let need = Math.max(0, (item.remainingMin ?? 0) - coveredMinutes(item, own.filter(stays), now));
    // Việc chỉ bị dời để nhường chỗ thì giữ đúng số phút đang có, không xếp thêm.
    const placed = movable.reduce((sum, { from, to }) => sum + to - from, 0);
    const complete = targetId === null || item.id === targetId || need <= placed;
    if (!complete) need = placed;
    return {
      item, due, late, need, complete, movable, floor: Math.min(limits.minSessionMin, need),
      slack: due === null ? Infinity : (late ? 0 : before(due)) - need,
    };
  };

  const scoped = input.items.filter((item) => inScope(item, input));
  let { sessions, works } = measure((block) => !canMove(block), scoped);
  const chosen = [...works].sort(byUrgency).slice(0, MAX_ITEMS);
  const kept = new Set(chosen.map((work) => work.item.id));
  const moves = (block: SchedulingBlock) => canMove(block) && kept.has(block.itemId);
  // Phiên của việc bị cắt vì quá nhiều việc cũng đứng yên, nên phải đo lại.
  if (chosen.length < works.length) ({ sessions, works } = measure((block) => !moves(block), chosen.map((work) => work.item)));

  return {
    now, window, spillTo, calendar, items, held: sessions,
    // Task được ưu tiên đứng trước mọi việc; mức ưu tiên gốc của nó không đổi.
    works: works.sort((a, b) => Number(b.item.id === targetId) - Number(a.item.id === targetId) || byUrgency(a, b)),
    windowCut: longest < asked.to ? longest : null,
    movableIds: new Set(input.blocks.filter(moves).map((block) => block.id)),
    droppedItems: scoped.length - chosen.length,
  };
}
