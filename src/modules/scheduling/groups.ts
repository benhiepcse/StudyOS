import { capOn } from "./advice";
import { type Day, eachDay } from "./calendar";
import { isoOf, minuteOf, type Span } from "./spans";
import type { Change, ChangeGroup, SchedulingBlock, SchedulingInput } from "./types";

// So lịch mới với lịch cũ, rồi gom các thay đổi cần nhau thành nhóm.

const spanOf = (time: { startAt: string; endAt: string }): Span => ({ from: minuteOf(time.startAt), to: minuteOf(time.endAt) });
const lengthOf = ({ from, to }: Span) => to - from;

/** `after`: các phiên mới của một việc, `before`: các phiên cũ mà engine được đụng tới của chính việc đó. */
function changesOf(itemId: string, before: SchedulingBlock[], after: Span[], due: number): Change[] {
  const old = [...before].sort((a, b) => minuteOf(a.startAt) - minuteOf(b.startAt) || (a.id < b.id ? -1 : 1));
  let fresh = [...after].sort((a, b) => a.from - b.from);
  const changes: Change[] = [];
  const pair = (same: (block: Span, session: Span) => boolean) => {
    fresh = fresh.filter((session) => {
      const at = old.findIndex((block) => same(spanOf(block), session));
      if (at < 0) return true;
      const [block] = old.splice(at, 1);
      const was = spanOf(block!);
      if (was.from !== session.from || was.to !== session.to) {
        changes.push(change(was.from === session.from ? "resize" : "move", block!, session));
      }
      return false;
    });
  };
  const change = (kind: Change["kind"], block: SchedulingBlock | null, session: Span | null): Change => ({
    kind, blockId: block?.id ?? null, itemId,
    before: block && { startAt: block.startAt, endAt: block.endAt, version: block.version },
    after: session && { startAt: isoOf(session.from), endAt: isoOf(session.to) },
    late: session !== null && session.to > due,
  });
  // Phiên còn nguyên không phải là thay đổi. Sau đó ưu tiên ghép phiên cùng giờ bắt đầu, rồi cùng độ dài, rồi theo thứ tự.
  pair((block, session) => block.from === session.from && block.to === session.to);
  pair((block, session) => block.from === session.from);
  pair((block, session) => lengthOf(block) === lengthOf(session));
  pair(() => true);
  for (const session of fresh) changes.push(change("create", null, session));
  for (const block of old) changes.push(change("remove", block, null));
  return changes;
}

/** Giới hạn phút mỗi ngày trên một số phiên. */
type Load = { blocks: SchedulingBlock[]; capOf: (day: number) => number };

/** `loads`: các giới hạn khác, ngoài giới hạn chung của mọi phiên. */
export function diff(input: SchedulingInput, movableIds: Set<string>, sessions: Map<string, Span[]>, days: Day[], loads: Load[] = []): ChangeGroup[] {
  const before = new Map<string, SchedulingBlock[]>();
  for (const block of input.blocks) if (movableIds.has(block.id)) before.set(block.itemId, [...(before.get(block.itemId) ?? []), block]);
  const changes = input.items.flatMap((item) =>
    changesOf(item.id, before.get(item.id) ?? [], sessions.get(item.id) ?? [], item.dueAt === null ? Infinity : minuteOf(item.dueAt)));
  return group(input, changes, days, [{ blocks: input.blocks, capOf: (day) => capOn(input.limits, days[day]!.weekday) }, ...loads]);
}

const firstMinute = ({ before, after }: Change) => Math.min(...[before, after].flatMap((time) => (time ? [minuteOf(time.startAt)] : [])));

function group(input: SchedulingInput, unsorted: Change[], days: Day[], loads: Load[]): ChangeGroup[] {
  const { breakMin } = input.limits;
  const key = (change: Change) => `${change.itemId} ${change.blockId ?? ""} ${change.after?.startAt ?? ""}`;
  const changes = unsorted.map((change) => ({ change, at: firstMinute(change), key: key(change) }))
    .sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1)).map(({ change }) => change);
  const parent = changes.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const join = (members: number[]) => { for (const i of members) parent[Math.max(root(i), root(members[0]!))] = Math.min(root(i), root(members[0]!)); };

  const was = changes.map(({ before }) => before && spanOf(before)), will = changes.map(({ after }) => after && spanOf(after));

  // Phiên mới lấy chỗ cũ của phiên khác, tính cả giờ nghỉ giữa hai phiên.
  will.forEach((next, i) => {
    if (next) was.forEach((old, j) => { if (old && i !== j && next.from < old.to + breakMin && old.from < next.to + breakMin) join([i, j]); });
  });

  // Áp dụng riêng từng thay đổi có thể làm một ngày vượt giới hạn thì mọi thay đổi chạm vào ngày đó đi cùng nhau.
  const perDay = days.map(() => ({ added: 0, arrives: false, members: [] as number[] }));
  changes.forEach((_, i) => {
    const delta = new Map<number, number>();
    if (was[i]) eachDay(days, was[i], (day, minutes) => delta.set(day, -minutes));
    if (will[i]) eachDay(days, will[i], (day, minutes) => { delta.set(day, (delta.get(day) ?? 0) + minutes); perDay[day]!.arrives = true; });
    for (const [day, minutes] of delta) {
      perDay[day]!.members.push(i);
      perDay[day]!.added += Math.max(0, minutes);
    }
  });
  for (const { blocks, capOf } of loads) {
    const now = days.map(() => 0);
    for (const block of blocks) eachDay(days, spanOf(block), (day, minutes) => { now[day]! += minutes; });
    perDay.forEach(({ added, arrives, members }, day) => { if (arrives && now[day]! + added > capOf(day)) join(members); });
  }

  const ofItem = new Map<string, number[]>();
  changes.forEach(({ itemId }, i) => ofItem.set(itemId, [...(ofItem.get(itemId) ?? []), i]));
  for (const item of input.items) {
    const mine = ofItem.get(item.id);
    if (!mine) continue;
    // Vừa bớt vừa thêm phút cho cùng một việc: làm nửa này mà thiếu nửa kia thì thừa phút. Phiên cũ nằm sau hạn vốn không
    // tính là đã xếp (xem `coveredMinutes`), nên dời nó về trước hạn là thêm phút.
    const due = item.dueAt === null || minuteOf(item.dueAt) <= minuteOf(input.now) ? Infinity : minuteOf(item.dueAt);
    const gains = mine.map((i) => (will[i] ? lengthOf(will[i]) : 0) - (was[i] && was[i].to <= due ? lengthOf(was[i]) : 0));
    if (!item.splittable || (gains.some((gain) => gain > 0) && gains.some((gain) => gain < 0))) join(mine);
    for (const needed of item.waitsFor) join([...mine, ...(ofItem.get(needed) ?? [])]);
  }

  const groups = new Map<number, Change[]>();
  changes.forEach((change, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), change]));
  return [...groups.values()].map((members, i) => ({ id: `g${i + 1}`, changes: members }));
}

/** Lịch sau khi áp dụng các nhóm đã chọn. Phiên mới mang mã tạm `new:…`; database sẽ đặt mã thật. */
export function applyGroups(blocks: SchedulingBlock[], groups: ChangeGroup[]): SchedulingBlock[] {
  const changes = groups.flatMap((one) => one.changes);
  const byBlock = new Map(changes.flatMap((change) => (change.blockId ? [[change.blockId, change] as const] : [])));
  return [
    ...blocks.flatMap((block) => {
      const change = byBlock.get(block.id);
      if (!change) return [block];
      // Cắt ngắn hay kéo dài thì giờ bắt đầu vẫn là giờ người dùng chọn; dời đi thì không.
      return change.after ? [{ ...block, ...change.after, origin: change.kind === "move" ? "schedule" as const : block.origin }] : [];
    }),
    ...changes.flatMap(({ blockId, itemId, after }) =>
      (blockId === null && after ? [{ id: `new:${itemId}:${after.startAt}`, itemId, ...after, locked: false, version: 1, origin: "schedule" as const }] : [])),
  ];
}
