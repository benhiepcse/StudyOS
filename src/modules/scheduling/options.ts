import { localDays } from "./calendar";
import { type Draft, draft, groupsOf } from "./draft";
import { priorityRank, type Scope } from "./scope";
import { clip, isoOf, merge, minuteOf, type Span, subtract } from "./spans";
import { type AvailabilityException, LOOKAHEAD_DAYS, type OptionKind, type PlanOption, type SchedulingInput, type Trigger } from "./types";

// Các phương án khi một task không đủ chỗ trong khoảng đã chọn (PRD 8.2). Không phương án nào tự áp dụng.

const MAX_DEFERRED = 3;
/** Thử mọi tổ hợp của ngần này việc: 92 lần xếp thử. */
const MAX_CANDIDATES = 8;
/** Giờ thức, để gợi ý thêm giờ rảnh. Hồ sơ chưa có mục này. */
const AWAKE = { from: 6 * 60, to: 23 * 60 };

type Priority = Extract<Trigger, { kind: "prioritize_task" }>;

/** Dữ liệu vào ứng với một phương án: dùng nó, không dùng dữ liệu gốc, để `validate` phương án đó. */
export const optionInput = (input: SchedulingInput, option: Pick<PlanOption, "trigger" | "addAvailability">): SchedulingInput =>
  withExtra({ ...input, trigger: option.trigger }, option.addAvailability);

const withExtra = (input: SchedulingInput, extra: AvailabilityException[]): SchedulingInput =>
  (extra.length ? { ...input, availability: { ...input.availability, exceptions: [...input.availability.exceptions, ...extra] } } : input);

export function planOptions(input: SchedulingInput, base: Draft): PlanOption[] {
  const { scope } = base;
  const calendar = scope.calendar;
  const [target] = scope.works;
  const { need, item } = target!;
  const trigger = { ...(input.trigger as Priority), spillUntil: isoOf(lookaheadEnd(scope, input.timezone)) };
  const shortOf = (plan: Draft) => need - plan.outcomes.get(item.id)!.placedMin;
  const option = (kind: OptionKind, plan: Draft | null, used: Trigger = input.trigger, extra: AvailabilityException[] = []): PlanOption => {
    const outcome = plan?.outcomes.get(item.id);
    const placedMin = outcome?.placedMin ?? 0, missingMin = outcome?.missingMin ?? need;
    const groups = plan ? groupsOf(input, plan) : [];
    const moved = new Set(groups.flatMap(({ changes }) => changes.map((change) => change.itemId)));
    return {
      kind, groups, placedMin, missingMin, laterMin: need - placedMin - missingMin,
      movedItemIds: input.items.map(({ id }) => id).filter((id) => id !== item.id && moved.has(id)), addAvailability: extra, trigger: used,
    };
  };

  const options: PlanOption[] = [];
  const deferral = findDeferral();
  if (deferral) options.push(option("defer_lower_priority", deferral.plan, deferral.trigger));
  if (item.splittable) {
    const split = draft({ ...input, trigger }, calendar);
    if (shortOf(split) < need) options.push(option("split", split, trigger));
  }
  // Người dùng nhập số phút mới rồi tạo lại đề xuất; ở đây chỉ báo số phút vừa với chỗ đang có.
  options.push({ ...option("reduce_estimate", null), placedMin: need - shortOf(base), missingMin: shortOf(base) });
  // Dời việc khác vẫn thiếu thì thêm giờ rảnh cho phần còn thiếu; còn dời là đủ thì thêm giờ là cách để khỏi phải dời.
  const start = deferral && shortOf(deferral.plan) > 0 ? deferral : { plan: base, trigger: input.trigger };
  const extended = extend(start.trigger, shortOf(start.plan));
  if (extended) options.push(option("extend_availability", extended.plan, start.trigger, extended.extra));
  options.push(option("accept_shortfall", null));
  return options;

  /** Tổ hợp nhỏ nhất đủ chỗ, thử từ việc ưu tiên thấp nhất. Không tổ hợp nào đủ thì lấy tổ hợp giúp được nhiều nhất. */
  function findDeferral(): { plan: Draft; trigger: Priority } | null {
    const inWindow = new Set(input.blocks.filter((block) => !block.locked && minuteOf(block.startAt) >= scope.window.from && minuteOf(block.endAt) <= scope.window.to).map((block) => block.itemId));
    const candidates = input.items
      .filter((other) => inWindow.has(other.id) && other.remainingMin !== null && priorityRank(other) > priorityRank(item) && !item.waitsFor.includes(other.id))
      .sort((a, b) => priorityRank(b) - priorityRank(a) || dueOf(b.dueAt) - dueOf(a.dueAt) || (a.id < b.id ? -1 : 1))
      .slice(0, MAX_CANDIDATES).map(({ id }) => id);
    let best: { plan: Draft; trigger: Priority } | null = null;
    let bestShort = shortOf(base);
    for (let size = 1; size <= MAX_DEFERRED; size++) {
      for (const alsoMove of combinations(candidates, size)) {
        const tried = { ...trigger, alsoMove };
        const plan = draft({ ...input, trigger: tried }, calendar);
        const onTime = alsoMove.every((id) => plan.outcomes.get(id)!.missingMin === 0);
        if (!onTime || shortOf(plan) >= bestShort) continue;
        [best, bestShort] = [{ plan, trigger: tried }, shortOf(plan)];
        if (bestShort === 0) return best;
      }
    }
    return best;
  }

  /** Thêm ít giờ nhất có thể trong ngày đầu của khoảng, ngoài giờ rảnh, giờ nghỉ, giờ bận và mọi phiên. */
  function extend(used: Trigger, short: number): { plan: Draft; extra: AvailabilityException[] } | null {
    const attempt = (spans: Span[]) => draft(withExtra({ ...input, trigger: used }, asExtra(spans)));
    let chosen: Span[] = [], left = short;
    const gaps = wakingGaps(input, scope);
    const whole = gaps.find((gap) => shortOf(attempt([gap])) === 0);
    for (const gap of whole ? [whole] : gaps) {
      const reached = shortOf(attempt([...chosen, gap]));
      if (reached >= left) continue;
      const enough = (span: Span) => shortOf(attempt([...chosen, span])) <= reached;
      const to = smallest(gap.from, gap.to, (end) => enough({ from: gap.from, to: end }));
      const from = -smallest(-to, -gap.from, (start) => enough({ from: -start, to }));
      chosen = [...chosen, { from, to }];
      left = reached;
      if (left === 0) break;
    }
    return chosen.length ? { plan: attempt(chosen), extra: asExtra(chosen) } : null;
  }
}

const dueOf = (dueAt: string | null) => (dueAt === null ? 9e15 : minuteOf(dueAt));
const asExtra = (spans: Span[]): AvailabilityException[] => spans.map(({ from, to }) => ({ startAt: isoOf(from), endAt: isoOf(to), kind: "available" }));

/** Số nhỏ nhất trong (low, high], theo bước 5 phút tính từ `low`, mà `ok` đúng. `ok(high)` đã đúng. */
function smallest(low: number, high: number, ok: (value: number) => boolean): number {
  let fails = 0, works = Math.ceil((high - low) / 5);
  while (works - fails > 1) {
    const middle = (fails + works) >> 1;
    if (ok(Math.min(high, low + middle * 5))) works = middle;
    else fails = middle;
  }
  return Math.min(high, low + works * 5);
}

const lookaheadEnd = ({ now, window }: Scope, timezone: string) => {
  const days = localDays({ from: Math.floor(now), to: now + (LOOKAHEAD_DAYS + 1) * 1440 }, timezone);
  return Math.max(window.to, days[LOOKAHEAD_DAYS - 1]!.to);
};

function wakingGaps(input: SchedulingInput, { window, calendar }: Scope): Span[] {
  const day = calendar.days.find(({ to }) => to > window.from);
  if (!day || window.to <= window.from) return [];
  const at = (minute: number) => Temporal.PlainDate.from(day.date).toZonedDateTime({ timeZone: input.timezone, plainTime: Temporal.PlainTime.from({ hour: minute / 60 }) }).epochMilliseconds / 60_000;
  const awake = clip([{ from: at(AWAKE.from), to: at(AWAKE.to) }], window);
  const sessions = input.blocks.map((block) => ({ from: minuteOf(block.startAt), to: minuteOf(block.endAt) }));
  return subtract(subtract(awake, calendar.free), merge([...calendar.closed, ...sessions]));
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}
