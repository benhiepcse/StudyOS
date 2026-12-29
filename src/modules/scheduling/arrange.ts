import { findSlot, inFreeTime, isOutside, openSpans, type Space, stillFits, take, type Taken, takenBy } from "./place";
import { coveredMinutes, type Scope, type Session, type Work } from "./scope";
import { minuteOf, type Span, withinSpan } from "./spans";
import type { ReasonCode, SchedulingInput } from "./types";

// Xếp lại một lượt: việc gấp chọn chỗ trước, phiên cũ còn hợp lệ đứng yên, việc ít gấp hơn nhận phần còn lại.

export type Outcome = {
  sessions: Session[];
  /** Phút nằm trong khoảng đã chọn. Phần còn lại của `sessions` nằm ngoài. */
  placedMin: number;
  missingMin: number;
  reason: ReasonCode | null;
  blockedBy: string[];
};

const lengthOf = ({ from, to }: Span) => to - from;
const total = (spans: Span[]) => spans.reduce((sum, span) => sum + lengthOf(span), 0);

/** Giữ các phiên sớm nhất cho tới đủ `need`; phiên cuối được cắt ngắn, và mượn phút của phiên dài nhất nếu quá ngắn. */
export function trimTo(sessions: Session[], need: number, floor: number): Session[] {
  const kept: Session[] = [];
  let left = need;
  for (const session of sessions) {
    if (left <= 0) break;
    if (lengthOf(session) <= left) kept.push(session);
    else if (left >= floor) kept.push({ ...session, to: session.from + left, keptEnd: false });
    else {
      const lack = floor - left;
      const donor = kept.reduce<Session | null>((best, one) => (best && lengthOf(best) >= lengthOf(one) ? best : one), null);
      if (!donor || lengthOf(donor) - lack < floor) break;
      kept[kept.indexOf(donor)] = { ...donor, to: donor.to - lack, keptEnd: false };
      kept.push({ ...session, to: session.from + floor, keptEnd: false });
    }
    left -= lengthOf(session);
  }
  return kept;
}

/** Độ dài phiên cho `left` phút còn lại. `whole`: phần để lại sau phiên này không được ngắn hơn phiên ngắn nhất. */
const sessionLength = (work: Work, left: number, maxSession: number, whole: boolean) => (room: number): number => {
  if (!work.item.splittable) return room >= left && left === work.need ? left : 0;
  let length = Math.min(room, left, maxSession);
  if (length < left) {
    if (whole && left - length < work.floor) length = left - work.floor;
    const round = length - (length % 5);
    if (round >= work.floor) length = round;
  }
  return length >= work.floor ? length : 0;
};

export function arrange(input: SchedulingInput, scope: Scope, current: Map<string, Session[]>): Map<string, Outcome> {
  const { calendar, works, window } = scope;
  const { trigger } = input;
  const limits = { ...input.limits, maxSessionMin: Math.max(input.limits.maxSessionMin, input.limits.minSessionMin) };
  const space: Space = { calendar, limits };
  const targetId = trigger.kind === "prioritize_task" ? trigger.itemId : null;
  const spread = trigger.kind === "optimize_range";
  const byId = new Map(works.map((work) => [work.item.id, work]));
  const committed = takenBy(calendar, scope.held);
  const outcomes = new Map<string, Outcome>();
  const heldEnds = heldEndsOf(input, scope);
  const latest = new Map(works.map((work) => [work, latestEnd(work)]));

  /** Việc phải xong trước lúc nào, dù khoảng đã chọn dài tới đâu. */
  function latestEnd({ item, due, late }: Work): number {
    let to = due === null || late ? Infinity : due;
    if (!input.items.some(({ waitsFor }) => waitsFor.includes(item.id))) return to;
    // Phiên đứng yên của việc chờ việc này không dời được, nên việc này phải xong trước đó.
    for (const session of scope.held) {
      if (session.from >= scope.now && scope.items.get(session.itemId)?.waitsFor.includes(item.id)) to = Math.min(to, session.from);
    }
    return to;
  }

  /** Các phiên cũ còn nằm trong giờ rảnh và trước hạn, đã bỏ phần thừa. */
  const wantedOf = (work: Work): Session[] => {
    if (blockedForever.has(work.item.id)) return [];
    const isTarget = work.item.id === targetId;
    if (isTarget && trigger.kind === "prioritize_task" && trigger.target === "asap") return [];
    const area = { from: window.from, to: Math.min(latest.get(work)!, isTarget ? window.to : scope.spillTo) };
    const good = usable(current.get(work.item.id) ?? [], area);
    if (!work.item.splittable) good.sort((a, b) => lengthOf(b) - lengthOf(a) || a.from - b.from).splice(1);
    return trimTo(good, work.need, work.floor);
  };
  const usable = (sessions: Session[], area: Span) =>
    sessions.filter((session) => withinSpan(session, area) && (inFreeTime(calendar, session) || isOutside(calendar, session)));

  const blockedForever = findBlocked(input, works, byId, heldEnds);
  const wanted = new Map(works.map((work) => [work.item.id, wantedOf(work)]));

  const outside = new Set([...wanted.values()].flat().filter((session) => isOutside(calendar, session)));

  const withSessions = works.filter((work) => wanted.get(work.item.id)!.length > 0);

  const isUrgent = (work: Work) => work.item.id === targetId || (work.due !== null && (work.late || work.due <= window.to || work.slack <= 0));
  /** Phiên của `other` phải nhường cho `work` khi thiếu chỗ. */
  const yieldsTo = (other: Work, work: Work) => work.item.id === targetId || (isUrgent(work) && other.slack > work.slack);
  /** Phiên của các việc chưa xét tới. Phiên tự đặt tay ngoài giờ rảnh không nhường chỗ cho ai. */
  const withWaiting = (work: Work, include: (other: Work) => boolean): Taken => {
    const taken: Taken = { sessions: [...committed.sessions], used: [...committed.used] };
    for (const other of withSessions) {
      if (other === work || outcomes.has(other.item.id)) continue;
      const stays = include(other);
      for (const session of wanted.get(other.item.id)!) if (stays || outside.has(session)) take(calendar, taken, session);
    }
    return taken;
  };

  function place(work: Work): Outcome {
    const { item, need, floor } = work;
    const blocked = blockedForever.get(item.id);
    if (blocked) return { sessions: [], placedMin: 0, missingMin: need, ...blocked };
    const waiting = item.waitsFor.filter((id) => (outcomes.has(id) ? outcomes.get(id)!.missingMin > 0 || !byId.get(id)!.complete : !heldEnds.has(id)));
    if (waiting.length) return { sessions: [], placedMin: 0, missingMin: need, reason: "BLOCKED_BY_DEPENDENCY", blockedBy: waiting };

    const ready = Math.max(-Infinity, ...item.waitsFor.map((id) => Math.max(heldEnds.get(id) ?? -Infinity, ...(outcomes.get(id)?.sessions ?? []).map((s) => s.to))));
    const isTarget = item.id === targetId;
    const from = Math.max(window.from, ready), to = latest.get(work)!;
    const area = { from, to: Math.min(to, isTarget ? window.to : scope.spillTo) };

    const own: Session[] = [];
    const mine = (base: Taken): Taken => {
      if (!own.length) return base;
      const taken = { sessions: [...base.sessions], used: [...base.used] };
      for (const session of own) take(calendar, taken, session);
      return taken;
    };
    const keep = (sessions: Session[]) => {
      for (const session of sessions) if (session.from >= from && stillFits(space, mine(committed), session)) own.push(session);
    };
    keep(wanted.get(item.id)!);
    if (total(own) === need) return done(own);

    // Trước hết né phiên của mọi việc khác; không đủ chỗ thì việc ít gấp hơn phải nhường.
    const quiet = withWaiting(work, () => true);
    const firm = isUrgent(work) ? withWaiting(work, (other) => !yieldsTo(other, work)) : quiet;
    const bases = firm === quiet ? [quiet] : [quiet, firm];
    const left = () => need - total(own);

    const tryOnce = (within: Span, whole: boolean): boolean => {
      for (const base of bases) {
        const taken = mine(base);
        const slot = findSlot(space, taken, openSpans(space, taken, within), sessionLength(work, left(), limits.maxSessionMin, whole), spread);
        if (slot) { own.push({ ...slot, itemId: item.id, keptStart: false, keptEnd: false, manual: false }); return true; }
      }
      return false;
    };
    const fill = (within: Span) => { while (left() > 0 && (tryOnce(within, true) || tryOnce(within, false))); };

    if (!item.splittable && own.length) {
      // Ước lượng đã tăng: kéo dài tại chỗ, không được thì dời cả phiên, vẫn không được thì để nguyên và báo thiếu.
      const [old] = own;
      if (!extend(own, left(), area, bases)) {
        own.length = 0;
        if (!tryOnce(area, true)) own.push(old!);
      }
    } else {
      fill(area);
      if (left() > 0 && left() < floor) extend(own, left(), area, bases);
    }
    // Lý do nói về khoảng đã chọn, kể cả khi phần thiếu của task được ưu tiên đã có chỗ ở ngày khác.
    const placedMin = total(own);
    const reason = left() > 0 ? whyShort(work, own, mine(firm), area) : null;
    if (isTarget && left() > 0) {
      const outside = usable(current.get(item.id) ?? [], { from, to }).filter((session) => session.to > window.to);
      if (item.splittable || !own.length) keep(trimTo(outside, left(), floor));
      if (scope.spillTo > window.to) fill({ from: Math.max(from, window.to), to: Math.min(to, scope.spillTo) });
    }
    return { ...done(own), placedMin, reason };

    function done(sessions: Session[]): Outcome {
      return { sessions, placedMin: total(sessions), missingMin: need - total(sessions), reason: null, blockedBy: [] };
    }
  }

  /** Phần còn lại quá ngắn để thành phiên riêng thì nối vào cuối một phiên của chính việc đó. */
  function extend(own: Session[], minutes: number, area: Span, bases: Taken[]): boolean {
    for (const base of bases) {
      for (const [i, session] of own.entries()) {
        const longer = { ...session, to: session.to + minutes, keptEnd: false };
        const { item, floor } = byId.get(session.itemId)!;
        if (lengthOf(longer) < floor || (item.splittable && lengthOf(longer) > limits.maxSessionMin)) continue;
        if (!withinSpan(longer, area) || !inFreeTime(calendar, longer)) continue;
        const others = { sessions: [...base.sessions], used: [...base.used] };
        for (const other of own) if (other !== session) take(calendar, others, other);
        if (stillFits(space, others, longer)) { own[i] = longer; return true; }
      }
    }
    return false;
  }

  function whyShort(work: Work, own: Session[], taken: Taken, area: Span): ReasonCode {
    const left = work.need - total(own);
    const spans = openSpans(space, taken, area);
    const fits = (room: Space, within: Span[], length: (room: number) => number) => findSlot(room, taken, within, length, false) !== null;
    const wants = sessionLength(work, left, limits.maxSessionMin, false);
    if (work.due !== null && !work.late && work.due <= window.from) return "AFTER_DEADLINE";
    if (work.item.splittable && left < work.floor) return "SESSION_TOO_SHORT";
    if (fits({ ...space, limits: { ...limits, dailyCapMin: Infinity, weekendCapMin: Infinity } }, spans, wants)) return "DAILY_CAP";
    if (fits(space, spans, (room) => (room >= 5 ? 5 : 0))) return "SESSION_TOO_SHORT";
    if (area.to < window.to && work.due === area.to && fits(space, openSpans(space, taken, { from: area.from, to: window.to }), wants)) return "AFTER_DEADLINE";
    return "NO_FREE_TIME";
  }

  // Việc sẵn sàng gấp nhất trước. `findBlocked` đã loại mọi vòng, nên luôn có việc sẵn sàng.
  const pending = [...works];
  while (pending.length) {
    const next = Math.max(0, pending.findIndex(({ item }) => blockedForever.has(item.id) || item.waitsFor.every((id) => !byId.has(id) || outcomes.has(id))));
    const [work] = pending.splice(next, 1);
    const outcome = place(work!);
    outcomes.set(work!.item.id, outcome);
    for (const session of outcome.sessions) take(calendar, committed, session);
  }
  return outcomes;
}

/** Các việc cần trước mà ở ngoài phạm vi và đã xếp đủ, và lúc xếp xong. Với việc trong phạm vi: phần đứng yên kết thúc lúc nào. */
function heldEndsOf(input: SchedulingInput, scope: Scope): Map<string, number> {
  const works = new Set(scope.works.map((work) => work.item.id));
  const ends = new Map<string, number>();
  // Chỉ cần biết về các việc mà một việc trong phạm vi đang chờ.
  for (const id of new Set(scope.works.flatMap((work) => work.item.waitsFor))) {
    const item = scope.items.get(id);
    if (!item) continue;
    const held = input.blocks.filter((block) => block.itemId === item.id && !scope.movableIds.has(block.id));
    const enough = item.remainingMin !== null && coveredMinutes(item, held, scope.now) >= item.remainingMin;
    if (works.has(item.id) || enough) ends.set(item.id, Math.max(-Infinity, ...held.map((block) => minuteOf(block.endAt)).filter((end) => end > scope.now)));
  }
  return ends;
}

/** Việc chắc chắn không xếp được, dù còn chỗ hay không. */
function findBlocked(input: SchedulingInput, works: Work[], byId: Map<string, Work>, heldEnds: Map<string, number>) {
  const blocked = new Map<string, { reason: ReasonCode; blockedBy: string[] }>();
  for (const { item } of works) {
    if (item.remainingMin === null) blocked.set(item.id, { reason: "NEEDS_ESTIMATE", blockedBy: [] });
    else if (item.cannotPlace) blocked.set(item.id, { reason: item.cannotPlace, blockedBy: [...item.waitsFor] });
  }
  // Mở dần từ các việc không chờ ai; việc còn lại nằm trong vòng, hoặc chờ một việc bị chặn.
  const open = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const { item } of works) {
      if (open.has(item.id) || blocked.has(item.id)) continue;
      if (item.waitsFor.every((id) => (byId.has(id) ? open.has(id) : heldEnds.has(id)))) { open.add(item.id); grew = true; }
    }
  }
  for (const { item } of works) {
    if (open.has(item.id) || blocked.has(item.id)) continue;
    blocked.set(item.id, { reason: "BLOCKED_BY_DEPENDENCY", blockedBy: item.waitsFor.filter((id) => (byId.has(id) ? !open.has(id) : !heldEnds.has(id))) });
  }
  return blocked;
}
