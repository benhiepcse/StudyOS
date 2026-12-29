import { capOn } from "./advice";
import { type Calendar, dayIndex, eachDay } from "./calendar";
import type { Session } from "./scope";
import { clip, merge, type Span, subtract, withinSpan } from "./spans";
import type { Limits } from "./types";

// Tìm chỗ cho một phiên. `validate.ts` cố ý không dùng gì ở đây.

/** Các phiên đã có chỗ và số phút đã dùng của từng ngày. */
export type Taken = { sessions: Session[]; used: number[]; /** Chỗ trống đã tính; bỏ đi khi thêm phiên. */ open?: Span[] };
export type Space = { calendar: Calendar; limits: Limits };

export const STEP = 5;
const roundUp = (minute: number) => Math.ceil(minute / STEP) * STEP;

export function take({ days }: Calendar, taken: Taken, session: Session): void {
  taken.sessions.push(session);
  taken.open = undefined;
  eachDay(days, session, (i, minutes) => { taken.used[i]! += minutes; });
}

export const takenBy = (calendar: Calendar, sessions: Session[]): Taken => {
  const taken: Taken = { sessions: [], used: calendar.days.map(() => 0) };
  for (const session of sessions) take(calendar, taken, session);
  return taken;
};

/** Số phút dài nhất từ `span.from` mà không ngày nào vượt giới hạn. */
function roomWithinCap({ calendar: { days }, limits }: Space, used: number[], { from, to }: Span): number {
  let at = from;
  for (let i = dayIndex(days, from); at < to && i < days.length; i++) {
    const end = Math.min(days[i]!.to, to);
    const room = Math.max(0, capOn(limits, days[i]!.weekday) - used[i]!);
    if (end - at > room) return at + room - from;
    at = end;
  }
  return at - from;
}

export const inFreeTime = ({ free }: Calendar, session: Span) => free.some((span) => withinSpan(session, span));

/** Phiên tự đặt tay ngoài giờ rảnh: vẫn hợp lệ ở đó, miễn là không trùng gì. */
export const isOutside = (calendar: Calendar, session: Session) =>
  session.manual && !inFreeTime(calendar, session) && calendar.clash.every((span) => span.to <= session.from || span.from >= session.to);

/** Phiên giữ nguyên chỗ có còn đứng được bên cạnh các phiên kia không. */
export function stillFits(space: Space, taken: Taken, session: Session): boolean {
  const { breakMin } = space.limits;
  const apart = (a: Session, b: Session) => a.to + (a.keptEnd && b.keptStart ? 0 : breakMin) <= b.from;
  return taken.sessions.every((other) => apart(other, session) || apart(session, other)) &&
    roomWithinCap(space, taken.used, session) === session.to - session.from;
}

/** Chỗ trống trong `within`, cách mọi phiên đủ giờ nghỉ. */
export function openSpans({ calendar, limits: { breakMin } }: Space, taken: Taken, within: Span): Span[] {
  taken.open ??= subtract(calendar.free, merge(taken.sessions.map(({ from, to }) => ({ from: from - breakMin, to: to + breakMin }))));
  return clip(taken.open, within);
}

/**
 * Chỗ sớm nhất, hoặc chỗ sớm nhất của ngày ít giờ nhất khi `spread`. `lengthFor` nhận số phút còn trống từ một điểm bắt
 * đầu và trả độ dài phiên, 0 là không dùng được.
 */
export function findSlot(space: Space, taken: Taken, spans: Span[], lengthFor: (room: number) => number, spread: boolean): Span | null {
  const { calendar: { days }, limits } = space;
  let best: Span | null = null, bestLoad = Infinity;
  for (const span of spans) {
    // Ngoài đầu chỗ trống, chỉ có thể bắt đầu muộn hơn vì giới hạn của một ngày: đợi tới khi phần nằm trong ngày đó vừa
    // đủ, hoặc sang hẳn ngày sau.
    const starts = [span.from];
    for (let i = dayIndex(days, span.from); i < days.length && days[i]!.to < span.to; i++) {
      starts.push(days[i]!.to - Math.max(0, capOn(limits, days[i]!.weekday) - taken.used[i]!), days[i]!.to);
    }
    for (const start of starts.map(roundUp).sort((a, b) => a - b)) {
      if (start < span.from || start >= span.to) continue;
      const load = spread ? taken.used[dayIndex(days, start)]! : 0;
      if (load >= bestLoad) continue;
      const length = lengthFor(roomWithinCap(space, taken.used, { from: start, to: span.to }));
      if (length <= 0) continue;
      if (!spread) return { from: start, to: start + length };
      [best, bestLoad] = [{ from: start, to: start + length }, load];
    }
  }
  return best;
}
