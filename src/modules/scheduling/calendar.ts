import { dayRange } from "@/shared/time/range";
import { clip, merge, minuteOf, type Span, subtract } from "./spans";
import type { Availability, SchedulingInput } from "./types";

/** Một ngày địa phương. Ngày đổi giờ mùa dài 23 hoặc 25 giờ. */
export type Day = Span & { date: string; weekday: number };

export type Calendar = {
  days: Day[];
  /** Giờ rảnh đã trừ giờ nghỉ, giờ bận, lịch cố định và quá khứ. Chưa trừ phiên nào. */
  free: Span[];
  /** Giờ nghỉ, giờ bận và lịch cố định: thêm giờ rảnh cũng không mở ra được. */
  closed: Span[];
  /** Lịch cố định, và giờ bận hay nghỉ của riêng một ngày: phiên tự đặt tay cũng phải tránh. Giờ nghỉ hằng tuần thì không. */
  clash: Span[];
};

const DAY = 1440;

/** Các ngày địa phương mà khoảng chạm vào. */
export function localDays({ from, to }: Span, timezone: string): Day[] {
  const days: Day[] = [];
  let date = Temporal.Instant.fromEpochMilliseconds(from * 60_000).toZonedDateTimeISO(timezone).toPlainDate();
  for (let start = from; start < to; date = date.add({ days: 1 })) {
    const range = dayRange(date, timezone);
    const day = { from: range.from.epochMilliseconds / 60_000, to: range.to.epochMilliseconds / 60_000 };
    days.push({ ...day, date: String(date), weekday: date.dayOfWeek % 7 });
    start = day.to;
  }
  return days;
}

const localMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Các đoạn của ngày có cùng độ lệch UTC. Chỉ ngày đổi giờ mùa mới có hơn một đoạn. */
function steadyParts(day: Day, timezone: string): (Span & { offset: number })[] {
  const parts: (Span & { offset: number })[] = [];
  let at = Temporal.Instant.fromEpochMilliseconds(day.from * 60_000).toZonedDateTimeISO(timezone);
  for (let from = day.from; from < day.to; ) {
    const next = day.to - day.from === DAY ? null : at.getTimeZoneTransition("next");
    const to = Math.min(day.to, next ? next.epochMilliseconds / 60_000 : Infinity);
    parts.push({ from, to, offset: at.offsetNanoseconds / 60e9 });
    if (next) at = next;
    from = to;
  }
  return parts;
}

/** Mọi lúc đồng hồ địa phương chỉ trong khoảng của quy tắc: giờ bị bỏ qua thì không có, giờ lặp lại thì có cả hai lần. */
function ruleSpans(rules: Availability["rules"], days: Day[], timezone: string): Span[] {
  return days.flatMap((day) => {
    const today = rules.filter((rule) => rule.weekday === day.weekday);
    if (!today.length) return [];
    const midnight = Date.parse(`${day.date}T00:00:00Z`) / 60_000;
    return steadyParts(day, timezone).flatMap((part) => {
      const zero = midnight - part.offset;
      return clip(today.map((rule) => ({
        from: zero + localMinute(rule.localStart), to: zero + (localMinute(rule.localEnd) || DAY),
      })), part);
    });
  });
}

/** Lịch cố định được nới ra phút tròn. */
const outward = ({ startAt, endAt }: { startAt: string; endAt: string }): Span =>
  ({ from: Math.floor(minuteOf(startAt)), to: Math.ceil(minuteOf(endAt)) });

/** `range` bắt đầu từ ngày sớm nhất cần đếm; chỗ trống chỉ tính từ `from`. */
export function buildCalendar(input: Pick<SchedulingInput, "timezone" | "availability" | "fixed">, range: Span, from: number): Calendar {
  const { timezone, availability: { rules, exceptions }, fixed } = input;
  const days = localDays(range, timezone);
  const all = { from, to: days.at(-1)!.to };
  const open = merge([
    ...ruleSpans(rules.filter((rule) => rule.kind === "available"), days, timezone),
    ...exceptions.filter((item) => item.kind === "available").map(outward),
  ]);
  const clash = merge([...exceptions.filter((item) => item.kind !== "available"), ...fixed].map(outward));
  const closed = merge([...ruleSpans(rules.filter((rule) => rule.kind === "break"), days, timezone), ...clash]);
  return { days, free: clip(subtract(open, closed), all), closed, clash };
}

/** Vị trí của ngày chứa `minute`; ngoài khoảng thì là ngày gần nhất. */
export function dayIndex(days: Day[], minute: number): number {
  let low = 0, high = days.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (days[middle]!.from <= minute) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Chia phút của một phiên cho các ngày nó chạm vào. */
export function eachDay(days: Day[], { from, to }: Span, visit: (index: number, minutes: number) => void): void {
  for (let i = dayIndex(days, from); i < days.length && days[i]!.from < to; i++) {
    const minutes = Math.min(to, days[i]!.to) - Math.max(from, days[i]!.from);
    if (minutes > 0) visit(i, minutes);
  }
}
