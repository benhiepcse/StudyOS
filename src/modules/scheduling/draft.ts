import { arrange, type Outcome } from "./arrange";
import { balance, MAX_MOVES } from "./balance";
import type { Calendar } from "./calendar";
import { diff } from "./groups";
import { readScope, type Scope, type Session } from "./scope";
import type { ChangeGroup, SchedulingInput } from "./types";

export type Draft = { scope: Scope; outcomes: Map<string, Outcome>; moreToBalance: boolean };

const MAX_PASSES = 6;

const sessionsOf = (outcomes: Map<string, Outcome>) => new Map([...outcomes].map(([id, { sessions }]) => [id, sessions]));
const signature = (sessions: Map<string, Session[]>) =>
  [...sessions].map(([id, list]) => `${id}:${list.map(({ from, to }) => `${from}-${to}`).sort().join()}`).sort().join(";");

const kept = (sessions: Map<string, Session[]>) =>
  new Map([...sessions].map(([id, list]) => [id, list.map((one) => ({ ...one, keptStart: true, keptEnd: true }))]));

export function draft(input: SchedulingInput, shared?: Calendar): Draft {
  const scope = readScope(input, shared);

  /** Xếp lại cho tới khi lượt sau không đổi gì nữa: một phiên rời chỗ có thể mở chỗ cho việc đã xét trước nó. */
  const settle = (start: Map<string, Session[]>): Map<string, Outcome> => {
    let current = start;
    let outcomes = arrange(input, scope, current);
    for (let pass = 1; pass < MAX_PASSES; pass++) {
      const next = sessionsOf(outcomes);
      if (signature(next) === signature(current)) break;
      current = kept(next);
      outcomes = arrange(input, scope, current);
    }
    return outcomes;
  };

  let outcomes = settle(new Map(scope.works.map((work) => [work.item.id, work.movable])));
  let moreToBalance = false;
  if (input.trigger.kind === "optimize_range") {
    // Dời xong thì ngày vừa nhẹ bớt có thể nhận thêm việc còn thiếu giờ, nên xếp lại rồi cân tiếp, trong cùng số lần dời.
    for (let left = MAX_MOVES; ; ) {
      const { sessions, moves } = balance(input, scope, sessionsOf(outcomes), left);
      if (!moves) break;
      if (!left) { moreToBalance = true; break; }
      left -= moves;
      outcomes = settle(kept(sessions));
    }
  }
  return { scope, outcomes, moreToBalance };
}

/** Tách khỏi `draft` vì tìm phương án phải xếp thử nhiều lần mà chỉ cần thay đổi của lần được chọn. */
export const groupsOf = (input: SchedulingInput, { scope, outcomes }: Draft): ChangeGroup[] =>
  diff(input, scope.movableIds, sessionsOf(outcomes), scope.calendar.days);
