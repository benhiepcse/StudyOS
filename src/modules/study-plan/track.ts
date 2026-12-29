import { transitionTask } from "@/modules/tasks/service";
import { clock } from "@/modules/scheduling/load";
import type { Tx } from "@/shared/db/client";
import { beginWrite, staleOrMissing } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { localParts } from "@/shared/time/local";
import {
  ANSWER_HOURS, type ItemDTO, lessonFinished, type Outcome, type PendingDTO, progressOf, type SessionDTO, stateOf, type StudyPlanDTO, type StudyPlanSummary,
} from "./domain";
import { readTree } from "./load";
import { rebalanceFits } from "./rebalance";
import type { OutcomeInput } from "./schema";

// Theo dõi: đọc kế hoạch cùng tiến độ, trả lời sau phiên, đánh dấu đã nắm. Tiến độ luôn tính từ câu trả lời lúc đọc.

type PlanRow = Omit<StudyPlanDTO, "items" | "sessions" | "attention" | "examAt" | "ended"> & { examAt: Date | null; timezone: string };
type SessionRow = Omit<SessionDTO, "startAt" | "endAt" | "state" | "answered"> & { planId: string; startAt: Date; endAt: Date; outcome: Outcome | null };
type ItemRow = Pick<ItemDTO, "taskId" | "title" | "status" | "taskVersion" | "kind" | "topicId" | "position" | "learnMin" | "practiceMin" | "mastered"> & { planId: string };

async function planRows(tx: Tx, where: ReturnType<Tx>): Promise<PlanRow[]> {
  return tx<PlanRow[]>`
    select p.id, p.title, p.subject_id as "subjectId", s.name as "subjectName", s.color, e.id as "examId", e.start_at as "examAt",
      p.start_date::text as "startDate", p.end_date::text as "endDate", p.settings, p.state, p.version, f.timezone
    from app.study_plans p join app.subjects s on s.id = p.subject_id join app.profiles f on f.id = p.user_id
      left join app.calendar_events e on e.id = p.exam_event_id and e.deleted_at is null
    where p.deleted_at is null and s.deleted_at is null and ${where} order by p.created_at desc, p.id`;
}

/** Phiên còn thấy được. Phiên học của bài đã xong mà chưa tới giờ thì đã ẩn. */
async function sessionRows(tx: Tx, planIds: string[], now: number): Promise<Map<string, SessionDTO[]>> {
  const rows = await tx<SessionRow[]>`
    select study_plan_id as "planId", id, task_id as "taskId", study_kind as kind, start_at as "startAt", end_at as "endAt", locked, version, outcome,
      outcome_min as "missingMin", recall_note as "recallNote", recall_rating as "recallRating"
    from app.time_blocks where study_plan_id = any (${planIds}::uuid[]) and deleted_at is null and placement = 'placed' order by start_at, id`;
  const found = new Map<string, SessionDTO[]>(planIds.map((id) => [id, []]));
  for (const { planId, outcome, startAt, endAt, ...row } of rows) {
    const time = { startAt: startAt.toISOString(), endAt: endAt.toISOString() };
    found.get(planId)!.push({ ...row, ...time, state: stateOf({ ...time, outcome }, now), answered: outcome !== null });
  }
  return found;
}

async function itemRows(tx: Tx, planIds: string[]): Promise<ItemRow[]> {
  return tx<ItemRow[]>`
    select i.plan_id as "planId", i.task_id as "taskId", t.title, t.status, t.version as "taskVersion", i.kind, p.id as "topicId", i.position,
      i.learn_min as "learnMin", i.practice_min as "practiceMin", i.mastered_at is not null as mastered
    from app.study_plan_items i join app.tasks t on t.id = i.task_id left join app.topics p on p.task_id = t.id and p.deleted_at is null
    where i.plan_id = any (${planIds}::uuid[]) and t.deleted_at is null order by i.position`;
}

type Tracked = Omit<ItemDTO, "chapterId" | "chapterName"> & { missed: number };
function track(items: ItemRow[], sessions: SessionDTO[]): Tracked[] {
  const mine = Map.groupBy(sessions, ({ taskId }) => taskId);
  return items.map(({ planId: _, ...item }) => {
    const learned = item.status === "completed";
    return { ...item, learned, ...progressOf({ ...item, learned }, mine.get(item.taskId) ?? []) };
  });
}

const total = <T,>(list: T[], of: (one: T) => number) => list.reduce((sum, one) => sum + of(one), 0);

export async function listPlans(tx: Tx, { subjectId }: { subjectId?: string }): Promise<StudyPlanSummary[]> {
  const now = await clock(tx);
  const plans = await planRows(tx, tx`p.state = 'active' ${subjectId ? tx`and p.subject_id = ${subjectId}` : tx``}`), ids = plans.map(({ id }) => id);
  const sessions = await sessionRows(tx, ids, Date.parse(now)), items = Map.groupBy(await itemRows(tx, ids), ({ planId }) => planId);
  return plans.map(({ examAt, timezone, settings: _, state: __, version: ___, ...plan }) => {
    const mine = sessions.get(plan.id)!, tracked = track(items.get(plan.id) ?? [], mine), lessons = tracked.filter(({ kind }) => kind === "lesson");
    return {
      ...plan, examAt: examAt?.toISOString() ?? null, ended: plan.endDate < localParts(Date.parse(now), timezone).date,
      lessons: lessons.length, learned: lessons.filter(({ learned }) => learned).length,
      doneMin: total(tracked, ({ doneMin }) => doneMin), plannedMin: total(tracked, ({ learnMin, practiceMin }) => learnMin + practiceMin),
      behindMin: total(tracked, ({ behindMin }) => behindMin), missed: total(tracked, ({ missed }) => missed),
      nextAt: mine.find(({ state }) => state === "upcoming" || state === "now")?.startAt ?? null,
      taskIds: lessons.map(({ taskId }) => taskId),
    };
  });
}

export async function getPlan(tx: Tx, id: string): Promise<StudyPlanDTO> {
  const now = await clock(tx), [plan] = await planRows(tx, tx`p.id = ${id}`);
  if (!plan) throw new ApiError("NOT_FOUND", 404);
  const { examAt, timezone, ...rest } = plan;
  const sessions = (await sessionRows(tx, [id], Date.parse(now))).get(id)!, tracked = track(await itemRows(tx, [id]), sessions);
  const tree = await readTree(tx, plan.subjectId), ended = plan.endDate < localParts(Date.parse(now), timezone).date;
  const behindMin = total(tracked, (one) => one.behindMin), missed = total(tracked, (one) => one.missed);
  const live = plan.state === "active" && !ended;
  const fits = !live || !behindMin || await rebalanceFits(tx, id, now);
  return {
    ...rest, examAt: examAt?.toISOString() ?? null, ended, sessions,
    items: tracked.map(({ missed: _, ...item }) => {
      const chapterId = (item.topicId && tree.lessons.get(item.topicId)?.chapterId) || null;
      return { ...item, chapterId, chapterName: chapterId && tree.chapters.get(chapterId)!.name };
    }),
    attention: { behindMin, missed, fits, suggest: live && (missed >= 2 || !fits) },
  };
}

/** Phiên vừa hết giờ mà chưa trả lời, và những kế hoạch đáng xếp lại. */
export async function pending(tx: Tx): Promise<PendingDTO> {
  const sessions = await tx<(Omit<PendingDTO["sessions"][number], "startAt" | "endAt"> & { startAt: Date; endAt: Date })[]>`
    select b.id, b.task_id as "taskId", b.study_kind as kind, b.start_at as "startAt", b.end_at as "endAt", b.version, t.title, p.id as "planId", p.title as "planTitle",
      case when b.study_kind = 'practice' then p.settings ->> 'practiceNote' end as note
    from app.time_blocks b join app.study_plans p on p.id = b.study_plan_id join app.tasks t on t.id = b.task_id
    where b.deleted_at is null and b.placement = 'placed' and b.outcome is null and p.state = 'active' and p.deleted_at is null and t.deleted_at is null
      and b.end_at <= now() and b.end_at > now() - make_interval(hours => ${ANSWER_HOURS})
    order by b.end_at desc, b.id limit 20`;
  const plans = (await listPlans(tx, {})).filter(({ ended, missed }) => !ended && missed >= 2);
  return {
    sessions: sessions.map(({ startAt, endAt, ...row }) => ({ ...row, startAt: startAt.toISOString(), endAt: endAt.toISOString() })),
    plans: plans.map(({ id, title, missed, behindMin }) => ({ id, title, missed, behindMin })),
  };
}

/**
 * Người dùng trả lời cho một phiên đã bắt đầu. Trả lời lại được bất cứ lúc nào. Khi mọi phần học và luyện của bài đã được trả lời là
 * xong thì bài được đánh dấu xong; phiên ôn của nó vẫn ở lại trên lịch.
 */
export async function answer(tx: Tx, id: string, version: number, input: OutcomeInput): Promise<{ planId: string; learned: boolean }> {
  const locked = await beginWrite(tx, { plan: true }), now = Date.parse(await clock(tx));
  const [block] = await tx<{ planId: string | null; taskId: string; kind: string; startAt: Date }[]>`
    select study_plan_id as "planId", task_id as "taskId", study_kind as kind, start_at as "startAt" from app.time_blocks
    where id = ${id} and deleted_at is null and placement = 'placed'`;
  if (!block?.planId) throw new ApiError("NOT_FOUND", 404);
  if (block.startAt.getTime() > now) throw invalid({ outcome: ["Phiên này chưa bắt đầu."] });
  const missing = input.outcome === "partial" ? input.missingMin : null;
  const { recallNote, recallRating } = input.outcome === "missed" ? { recallNote: null, recallRating: null } : input;
  const { count } = await tx`
    update app.time_blocks set outcome = ${input.outcome}, outcome_min = ${missing},
      recall_note = ${recallNote === undefined ? tx`recall_note` : recallNote}, recall_rating = ${recallRating === undefined ? tx`recall_rating` : recallRating},
      version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "time_blocks", id);
  if (block.kind === "review") return { planId: block.planId, learned: false };

  const [item] = track(await itemRows(tx, [block.planId]), []).filter(({ taskId }) => taskId === block.taskId);
  const sessions = (await sessionRows(tx, [block.planId], now)).get(block.planId)!.filter(({ taskId }) => taskId === block.taskId);
  const learned = !!item && !item.learned && lessonFinished(item, sessions);
  if (learned) await transitionTask(tx, item.taskId, item.taskVersion, "completed");
  return { planId: block.planId, learned };
}

/** Chỉ người dùng đánh dấu "đã nắm". */
export async function setMastered(tx: Tx, planId: string, taskId: string, mastered: boolean): Promise<{ mastered: boolean }> {
  await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.study_plan_items i set mastered_at = ${mastered ? tx`coalesce(mastered_at, now())` : null}
    from app.study_plans p where p.id = i.plan_id and p.deleted_at is null and i.plan_id = ${planId} and i.task_id = ${taskId} and i.kind = 'lesson'`;
  if (!count) throw new ApiError("NOT_FOUND", 404);
  return { mastered };
}
