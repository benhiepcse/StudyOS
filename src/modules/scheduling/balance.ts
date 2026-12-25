import { eachDay } from "./calendar";
import { findSlot, isOutside, openSpans, type Space, takenBy } from "./place";
import type { Scope, Session, Work } from "./scope";
import { clip } from "./spans";
import type { SchedulingInput } from "./types";

/** Mỗi lần bấm "Cân bằng tuần" dời nhiều nhất ngần này phiên. */
export const MAX_MOVES = 10;
/** Khoảng cách giữa hai ngày phải giảm ít nhất ngần này phút thì mới đáng dời. */
const MIN_GAIN = 30;

/**
 * Dời phiên từ ngày nhiều giờ sang ngày ít giờ. Mỗi lần chọn cặp ngày cách nhau nhiều nhất mà còn dời được, và phiên làm khoảng
 * cách giảm nhiều nhất, nên số lần dời ít. Với `limit` 0 thì chỉ trả lời còn dời được nữa không: `moves` là 1 hoặc 0.
 */
export function balance(input: SchedulingInput, scope: Scope, sessions: Map<string, Session[]>, limit: number) {
  const { calendar, works, held, window } = scope, { days } = calendar;
  const space: Space = { calendar, limits: input.limits };
  const byId = new Map(works.map((work) => [work.item.id, work]));
  const longest = Math.max(input.limits.maxSessionMin, input.limits.minSessionMin);
  const lengthOf = (session: Session) => session.to - session.from;
  const next = new Map([...sessions].map(([id, list]) => [id, [...list]]));

  const canGo = (session: Session) => {
    const work = byId.get(session.itemId)!, length = lengthOf(session);
    return length >= work.floor && (length <= longest || !work.item.splittable) && !isOutside(calendar, session);
  };

  /** Phiên phải nằm sau mọi việc nó chờ, trước hạn, và trước mọi việc chờ nó. */
  const areaOf = ({ item, due, late }: Work, all: Session[]) => {
    const area = { from: window.from, to: due === null || late ? window.to : Math.min(due, window.to) };
    for (const other of all) {
      if (other.to > scope.now && item.waitsFor.includes(other.itemId)) area.from = Math.max(area.from, other.to);
      if (other.from >= scope.now && scope.items.get(other.itemId)?.waitsFor.includes(item.id)) area.to = Math.min(area.to, other.from);
    }
    return area;
  };

  function moveOnce(): boolean {
    const mine = [...next.values()].flat(), all = [...held, ...mine];
    const load = days.map(() => 0);
    for (const session of all) eachDay(days, session, (i, minutes) => { load[i]! += minutes; });
    const shown = days.flatMap((day, i) => (day.to > window.from && day.from < window.to ? [i] : []));
    const pairs = shown.flatMap((from) => shown.map((to) => ({ from, to, gap: load[from]! - load[to]! })))
      .filter(({ gap }) => gap >= MIN_GAIN).sort((a, b) => b.gap - a.gap || a.from - b.from || a.to - b.to);
    for (const { from, to, gap } of pairs) {
      const gain = (session: Session) => gap - Math.abs(gap - 2 * lengthOf(session));
      const candidates = mine
        .filter((session) => session.from >= days[from]!.from && session.to <= days[from]!.to && gain(session) >= MIN_GAIN && canGo(session))
        .sort((a, b) => gain(b) - gain(a) || a.from - b.from);
      for (const session of candidates) {
        const others = all.filter((one) => one !== session), taken = takenBy(calendar, others);
        const spans = clip(openSpans(space, taken, areaOf(byId.get(session.itemId)!, others)), days[to]!);
        const slot = findSlot(space, taken, spans, (room) => (room >= lengthOf(session) ? lengthOf(session) : 0), false);
        if (!slot) continue;
        const list = next.get(session.itemId)!;
        list[list.indexOf(session)] = { ...slot, itemId: session.itemId, keptStart: false, keptEnd: false, manual: false };
        return true;
      }
    }
    return false;
  }

  if (limit === 0) return { sessions, moves: moveOnce() ? 1 : 0 };
  let moves = 0;
  while (moves < limit && moveOnce()) moves++;
  return { sessions: next, moves };
}
