import { localDays } from "@/modules/scheduling/calendar";
import { applyGroups, diff } from "@/modules/scheduling/groups";
import type { ChangeGroup, SchedulingBlock, SchedulingInput, SchedulingItem } from "@/modules/scheduling/types";
import type { Tx } from "@/shared/db/client";
import { ApiError, invalid } from "@/shared/http/errors";
import { localParts } from "@/shared/time/local";
import { dayRange } from "@/shared/time/range";
import { type BlockKind, creditOf, type Outcome, type SessionDTO, stateOf } from "./domain";
import { buildStudyPlan } from "./engine/build";
import type { KeptSession, StudyInput, StudyResult, StudySession, StudyTopic } from "./engine/types";
import { validateStudyPlan } from "./engine/validate";
import { around, engineSettings, groupsOf, hashOf, minuteOf, needsWithin, readTree } from "./load";
import { running } from "./running";
import type { StudyPlanSettings } from "./schema";

// Xếp lại phần chưa học. Phiên đã qua, phiên khóa và bài đã học giữ nguyên. Ở đây chỉ tính ra đề xuất; lưu, xem, áp dụng từng phần và
// hoàn tác dùng chung với xếp lịch tự động (src/modules/scheduling/service.ts).

type Block = SessionDTO & { startMin: number; endMin: number };
type Item = { taskId: string; kind: "lesson" | "group" | "final"; learnMin: number; practiceMin: number; covers: string[]; completedAt: Date | null; done: boolean; title: string };
export type StudyRebalance = { input: StudyInput; result: StudyResult; groups: ChangeGroup[]; state: SchedulingInput; endAt: string; hash: string; /** Mỗi "việc" của `state` là gì. */ parts: Map<string, Omit<StudySession, "from" | "to">>; movable: Set<string>; missing: { itemId: string; minutes: number }[] };

const partKey = (taskId: string, kind: BlockKind) => `${taskId} ${kind}`;
const splitKey = (key: string) => { const [taskId, kind] = key.split(" "); return { taskId: taskId!, kind: kind as BlockKind }; };

export async function rebalance(tx: Tx, planId: string, now: string): Promise<StudyRebalance> {
  const [plan] = await tx<{ subjectId: string; startDate: string; endDate: string; settings: StudyPlanSettings; examAt: Date | null }[]>`
    select p.subject_id as "subjectId", p.start_date::text as "startDate", p.end_date::text as "endDate", p.settings,
      (select e.start_at from app.calendar_events e where e.id = p.exam_event_id and e.deleted_at is null) as "examAt"
    from app.study_plans p where p.id = ${planId} and ${running(tx)}`;
  if (!plan) throw invalid({ studyPlanId: ["Kế hoạch này đã dừng hoặc đã qua ngày kết thúc."] });
  const { settings, startDate, endDate } = plan, surroundings = await around(tx, now, plan, planId), { timezone } = surroundings;
  const moment = Date.parse(now), dateOf = (instant: string | number) => localParts(instant, timezone).date;
  const tree = await readTree(tx, plan.subjectId), byTask = new Map([...tree.lessons.values()].flatMap((one) => (one.task ? [[one.task.id, one]] : [])));
  const items = await tx<Item[]>`
    select i.task_id as "taskId", i.kind, i.learn_min as "learnMin", i.practice_min as "practiceMin", i.covers, t.completed_at as "completedAt", t.status = 'completed' as done, t.title
    from app.study_plan_items i join app.tasks t on t.id = i.task_id where i.plan_id = ${planId} and t.deleted_at is null order by i.position`;
  const rows = await tx<(Omit<Block, "startAt" | "endAt" | "state" | "answered"> & { startAt: Date; endAt: Date; outcome: Outcome | null })[]>`
    select id, task_id as "taskId", study_kind as kind, start_at as "startAt", end_at as "endAt", locked, version, outcome, outcome_min as "missingMin"
    from app.time_blocks where study_plan_id = ${planId} and deleted_at is null and placement = 'placed' order by start_at, id`;
  const blocks = rows.map(({ startAt, endAt, outcome, ...row }): Block => {
    const time = { startAt: startAt.toISOString(), endAt: endAt.toISOString() };
    return { ...row, ...time, startMin: minuteOf(startAt), endMin: minuteOf(endAt), state: stateOf({ ...time, outcome }, moment), answered: outcome !== null };
  });
  const known = new Set(items.map(({ taskId }) => taskId));
  const past = blocks.filter(({ state }) => state !== "upcoming"), future = blocks.filter(({ state, taskId }) => state === "upcoming" && known.has(taskId));
  const kept = future.filter(({ locked }) => locked), movable = future.filter(({ locked }) => !locked);

  // Engine gọi bài theo mã chủ đề. Bài đã bị xóa khỏi môn thì không xếp lại, và phiên của nó đứng yên.
  const topicOf = (taskId: string) => byTask.get(taskId)?.id ?? null;
  const lessons = items.filter(({ kind, taskId }) => kind === "lesson" && byTask.has(taskId)), chosen = new Set(lessons.map(({ taskId }) => topicOf(taskId)!));
  const lost = new Set(items.filter(({ kind, taskId }) => kind === "lesson" && !byTask.has(taskId)).map(({ taskId }) => taskId));
  const sum = (list: Block[], of: (one: Block) => number) => list.reduce((total, one) => total + of(one), 0), length = ({ startMin, endMin }: Block) => endMin - startMin;
  const topics = lessons.map(({ taskId, learnMin, practiceMin, done, completedAt }): StudyTopic => {
    const lesson = byTask.get(taskId)!, mine = (list: Block[], kind: BlockKind) => list.filter((one) => one.taskId === taskId && one.kind === kind);
    const need = (kind: "learn" | "practice", minutes: number) => Math.ceil(Math.max(0, minutes - sum(mine(past, kind), creditOf) - sum(mine(kept, kind), length)) / 5) * 5;
    // Phần "còn thiếu" của phiên luyện được tính vào luyện; kế hoạch không có phần luyện thì cả hai đều là học.
    const left = done ? { learn: 0, practice: 0 } : { learn: need("learn", learnMin), practice: need("practice", practiceMin) };
    const last = past.findLast((one) => one.taskId === taskId && (one.kind === "learn" || one.kind === "practice") && creditOf(one) > 0);
    const held = kept.some((one) => one.taskId === taskId && one.kind !== "review");
    const learnedAt = done ? completedAt?.getTime() ?? moment : left.learn + left.practice === 0 && !held && last ? last.endMin * 60_000 - 1 : null;
    const reviewed = mine(past, "review").filter(({ state }) => state !== "missed").length + mine(kept, "review").length;
    return {
      id: lesson.id, groupId: lesson.chapterId, difficulty: lesson.difficulty, importance: lesson.priority, position: lesson.place,
      needs: needsWithin(tree, lesson.id, chosen), manualMin: null, left, learnedOn: learnedAt === null ? null : dateOf(learnedAt), reviewDays: settings.reviewDays.slice(reviewed),
    };
  });
  const held = (taskId: string) => past.some((one) => one.taskId === taskId && one.state !== "missed") || kept.some((one) => one.taskId === taskId);
  const groups = groupsOf(tree, topics), shared = items.filter(({ kind }) => kind !== "lesson");
  const chaptersOf = (item: Item) => new Set(item.covers.flatMap((taskId) => byTask.get(taskId)?.chapterId ?? []));
  const open = shared.filter((item) => item.kind === "group" && !item.done && !held(item.taskId));
  const final = shared.find(({ kind }) => kind === "final");
  const input: StudyInput = {
    ...surroundings, startDate, endDate, examAt: plan.examAt && minuteOf(plan.examAt), settings: engineSettings(settings), groups, topics,
    kept: [...past.filter(({ startMin }) => dateOf(startMin * 60_000) >= dateOf(moment)), ...kept, ...future.filter(({ taskId, locked }) => lost.has(taskId) && !locked)]
      .map(({ startMin, endMin, taskId, kind }): KeptSession => ({ from: startMin, to: endMin, topicId: topicOf(taskId), kind: kind === "group" ? "review" : kind })),
    // Chương nào không còn buổi ôn chung đang chờ thì coi như đã ôn.
    reviewedGroups: groups.filter(({ id }) => !open.some((item) => chaptersOf(item).has(id))).map(({ id }) => id),
    finalMin: final && !final.done && !held(final.taskId) ? final.learnMin : 0, relaxed: true,
  };
  const result = buildStudyPlan(input);

  // Mỗi task và loại phiên là một "việc" khi so sánh, để phiên học không bao giờ biến thành phiên ôn.
  const taskFor = ({ topicId, kind, groupIds }: StudySession): string | null => {
    if (topicId) return byTaskOf(topicId);
    if (kind === "final") return final?.taskId ?? null;
    return open.find((item) => { const chapters = chaptersOf(item); return groupIds.some((id) => chapters.has(id)); })?.taskId ?? null;
  };
  const byTaskOf = (topicId: string) => tree.lessons.get(topicId)!.task!.id;
  const planned = new Map<string, StudySession[]>();
  for (const session of result.sessions) {
    const taskId = taskFor(session);
    if (!taskId) continue;
    const key = partKey(taskId, session.kind === "review" && !session.topicId ? "group" : session.kind);
    planned.set(key, [...(planned.get(key) ?? []), session]);
  }
  const moving = movable.filter(({ taskId }) => !lost.has(taskId));
  const before = await tx<{ id: string; itemId: string; startAt: Date; endAt: Date; locked: boolean; version: number }[]>`
    select id, coalesce(task_id, hub_task_id) as "itemId", start_at as "startAt", end_at as "endAt", locked, version from app.time_blocks
    where deleted_at is null and placement = 'placed' and end_at > ${now} and start_at < ${dayRange(Temporal.PlainDate.from(endDate), timezone).to.toString()} order by start_at, id`;
  const keys = new Map(blocks.map((one) => [one.id, partKey(one.taskId, one.kind)]));
  const all: SchedulingBlock[] = before.map(({ id, itemId, startAt, endAt, locked, version }) =>
    ({ id, itemId: keys.get(id) ?? itemId, startAt: startAt.toISOString(), endAt: endAt.toISOString(), locked, version, origin: "schedule" }));
  const lessonParts = (taskId: string): string[] => [partKey(taskId, "learn"), partKey(taskId, "practice")];
  const parts = [...new Set([...planned.keys(), ...moving.map(({ taskId, kind }) => partKey(taskId, kind))])].sort().map((key): SchedulingItem => {
    const { taskId, kind } = splitKey(key), topicId = topicOf(taskId), needs = topicId ? needsWithin(tree, topicId, chosen).flatMap((id) => lessonParts(byTaskOf(id))) : [];
    const waitsFor = kind === "learn" ? needs : kind === "practice" ? [...needs, partKey(taskId, "learn")] : kind === "review" ? lessonParts(taskId)
      : items.find((item) => item.taskId === taskId)!.covers.flatMap(lessonParts);
    return { id: key, title: "", remainingMin: null, priority: "medium", dueAt: null, splittable: true, waitsFor, hubId: null };
  });
  const endAt = new Date(dayRange(Temporal.PlainDate.from(endDate), timezone).to.epochMilliseconds).toISOString();
  const state: SchedulingInput = {
    now, timezone, window: { startAt: now, endAt }, trigger: { kind: "optimize_range" }, items: parts, fixed: surroundings.fixed, blocks: all,
    availability: surroundings.availability, limits: { dailyCapMin: surroundings.dailyCapMin, weekendCapMin: surroundings.weekendCapMin, minSessionMin: 5, maxSessionMin: settings.sessionMin, breakMin: settings.breakMin },
  };
  const days = localDays({ from: input.now, to: minuteOf(endAt) }, timezone), own = all.filter(({ id }) => keys.has(id));
  const movedIds = new Set(moving.map(({ id }) => id));
  const describe = (key: string): Omit<StudySession, "from" | "to"> => {
    const { taskId, kind } = splitKey(key), item = items.find((one) => one.taskId === taskId)!;
    return kind === "group" || kind === "final" ? { topicId: null, kind: kind === "group" ? "review" : "final", groupIds: [...chaptersOf(item)] } : { topicId: topicOf(taskId), kind, groupIds: [] };
  };
  const changed = diff(state, movedIds, planned, days, [{ blocks: own, capOf: (day) => settings.dailyMin[days[day]!.weekday]! }]);
  return {
    input, result, state, endAt, groups: changed, parts: new Map(parts.map(({ id }) => [id, describe(id)])), movable: movedIds,
    missing: result.topics.flatMap(({ id, missingMin }) => (missingMin ? [{ itemId: byTaskOf(id), minutes: missingMin }] : [])),
    hash: hashOf([input, all, items.map(({ taskId, done }) => [taskId, done]), moving.map(({ id }) => id)]),
  };
}

/** Các nhóm với mã task thật, kèm loại phiên: dạng được lưu và hiện ra. */
export const namedGroups = (groups: ChangeGroup[], studyPlanId: string): ChangeGroup[] => groups.map((group) => ({
  ...group, changes: group.changes.map((change) => { const { taskId, kind } = splitKey(change.itemId); return { ...change, itemId: taskId, study: { planId: studyPlanId, kind } }; }),
}));

/** Áp dụng riêng những nhóm này thì kế hoạch có phạm luật nào mà trước đó chưa phạm không. */
export function breaksRules({ input, state, parts, movable }: StudyRebalance, groups: ChangeGroup[]): boolean {
  const broken = (blocks: SchedulingBlock[]) => validateStudyPlan(input, blocks
    .filter(({ id, itemId }) => parts.has(itemId) && (movable.has(id) || id.startsWith("new:")))
    .map(({ itemId, startAt, endAt }) => ({ ...parts.get(itemId)!, from: minuteOf(startAt), to: minuteOf(endAt) }))).map(({ rule, at }) => `${rule} ${at}`);
  const before = new Set(broken(state.blocks));
  return broken(applyGroups(state.blocks, groups)).some((one) => !before.has(one));
}

export async function rebalanceFits(tx: Tx, planId: string, now: string): Promise<boolean> {
  try {
    return (await rebalance(tx, planId, now)).result.missingMin === 0;
  } catch (error) {
    if (error instanceof ApiError) return true;
    throw error;
  }
}
