import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { taskText } from "@/modules/academic/topic-service";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { daysBetween, localParts } from "@/shared/time/local";
import { clock } from "@/modules/scheduling/load";
import type { PreviewDTO, TemplateDTO } from "./domain";
import { buildStudyPlan } from "./engine/build";
import { forecastOf, horizonOf } from "./engine/forecast";
import { studyOptions } from "./engine/options";
import type { StudyInput, StudyResult, StudySession, StudyTopic } from "./engine/types";
import { validateStudyPlan } from "./engine/validate";
import { around, engineSettings, examStart, groupsOf, hashOf, needsWithin, readTree, type Tree } from "./load";
import { running } from "./running";
import type { ConfirmInput, NewTemplate, PlanPatch, PreviewInput } from "./schema";

// Tạo và sửa kế hoạch học. Theo dõi và xếp lại ở track.ts và rebalance.ts. Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ
// liệu của người đang đăng nhập.

// Xem trước ------------------------------------------------------------------------

type Draft = { input: StudyInput; tree: Tree; result: StudyResult; hash: string; examAt: Date | null };

async function draft(tx: Tx, request: PreviewInput, now: string): Promise<Draft> {
  const { subjectId, examId, startDate, endDate, lessonIds, settings } = request;
  await existingSubject(tx as WriteTx, subjectId);
  const examAt = examId ? await examStart(tx, examId, subjectId, now) : null;
  const surroundings = await around(tx, now, { startDate, endDate }), { timezone } = surroundings;
  const today = localParts(Date.parse(now), timezone).date;
  if (startDate < today) throw invalid({ startDate: ["Ngày bắt đầu phải từ hôm nay trở đi."] });
  if (examAt && endDate > localParts(examAt.getTime(), timezone).date) throw invalid({ endDate: ["Ngày kết thúc không được sau ngày thi."] });

  const tree = await readTree(tx, subjectId), chosen = new Set(lessonIds);
  if ([...chosen].some((id) => !tree.lessons.has(id))) throw invalid({ lessonIds: ["Có bài không còn trong môn, hoặc đã được chia nhỏ. Hãy chọn lại."] });
  const busy = await tx<{ name: string; plan: string }[]>`
    select t.name, p.title as plan from app.study_plan_items i join app.study_plans p on p.id = i.plan_id join app.topics t on t.task_id = i.task_id
    where t.id = any (${lessonIds}::uuid[]) and ${running(tx)} order by t.name limit 1`;
  if (busy.length) throw invalid({ lessonIds: [`“${busy[0]!.name}” đang nằm trong kế hoạch “${busy[0]!.plan}”.`] });

  const own = new Map(request.minutes.map(({ id, min }) => [id, min])), finished = await completedOn(tx, lessonIds, timezone);
  const topics = [...tree.lessons.values()].filter(({ id }) => chosen.has(id)).map((lesson): StudyTopic => {
    const { id, chapterId, difficulty, priority, durationMin, place } = lesson, manual = own.has(id) ? own.get(id)! : durationMin;
    return {
      id, groupId: chapterId, difficulty, importance: priority, position: place, needs: needsWithin(tree, id, chosen),
      manualMin: manual && Math.ceil(manual / 5) * 5, left: null, learnedOn: finished.get(id) ?? null, reviewDays: settings.reviewDays,
    };
  });
  const input: StudyInput = {
    ...surroundings, startDate, endDate, examAt: examAt && examAt.getTime() / 60_000, settings: engineSettings(settings), groups: groupsOf(tree, topics), topics,
    kept: [], reviewedGroups: [], finalMin: null, relaxed: false,
  };
  const result = buildStudyPlan(input);
  checkPlan(input, result);
  return { input, tree, result, examAt, hash: hashOf([result.sessions, result.topics, request.title, examId]) };
}

/** Kế hoạch phạm luật là lỗi của engine: trả 500, và nhật ký chỉ ghi tên các luật. */
export function checkPlan(input: StudyInput, { sessions, topics }: StudyResult): void {
  const missing = topics.filter(({ missingMin }) => missingMin > 0).map(({ id }) => id);
  const rules = [...new Set(validateStudyPlan(input, sessions, missing).map(({ rule }) => rule))].join(",");
  if (rules) throw Object.assign(new Error("Kế hoạch học phạm luật."), { name: "InvalidStudyPlan", code: rules });
}

async function completedOn(tx: Tx, topicIds: string[], timezone: string): Promise<Map<string, string>> {
  const rows = await tx<{ id: string; at: Date }[]>`
    select p.id, coalesce(t.completed_at, t.updated_at) as at from app.topics p join app.tasks t on t.id = p.task_id
    where p.id = any (${topicIds}::uuid[]) and t.status = 'completed' and t.deleted_at is null`;
  return new Map(rows.map(({ id, at }) => [id, localParts(at.getTime(), timezone).date]));
}

/** Chỉ đọc: chưa có gì được lưu. */
export async function previewPlan(tx: Tx, request: PreviewInput): Promise<PreviewDTO> {
  const now = await clock(tx), { input, tree, result, hash, examAt } = await draft(tx, request, now);
  // Kéo dài kế hoạch thì phải biết lịch của cả những ngày sau ngày kết thúc đang chọn.
  const wide = result.missingMin ? { ...input, ...(await around(tx, now, { startDate: request.startDate, endDate: horizonOf(request.startDate) })) } : null;
  const forecast = wide && forecastOf(wide, result);
  const chosen = new Set(request.lessonIds), names = (id: string) => tree.lessons.get(id)!.name;
  return {
    now, hash, timezone: input.timezone, result, examAt: examAt?.toISOString() ?? null,
    forecast,
    // Cùng một ngày với dự kiến: `studyOptions` thử từng tuần nên có thể muộn hơn mức cần.
    options: wide ? studyOptions(wide).map((one) => (one.kind === "more_days" && forecast?.endDate ? { ...one, endDate: forecast.endDate, addDays: daysBetween(request.endDate, forecast.endDate) } : one)) : [],
    lessons: input.topics.map(({ id, groupId, manualMin }) => ({ id, name: names(id), chapterId: groupId, minutes: manualMin })),
    chapters: input.groups.map(({ id }) => ({ id, name: tree.chapters.get(id)!.name })),
    outside: input.topics.flatMap(({ id, learnedOn }) => (learnedOn ? [] : [...(tree.needs.get(id) ?? [])]
      .filter((need) => !chosen.has(need) && tree.lessons.get(need)!.task?.status !== "completed").map((need) => ({ lesson: names(id), needs: names(need) })))),
  };
}

// Xác nhận ----------------------------------------------------------------------------

const MAX_AGE_MS = 2 * 3_600_000;
/** Đồng hồ máy chủ có lúc bị chỉnh lùi một chút, nên bản vừa xem có thể mang giờ hơi sớm hơn bây giờ. */
const CLOCK_SLIP_MS = 10_000;
const minutesOf = (sessions: StudySession[]) => sessions.reduce((sum, { from, to }) => sum + to - from, 0);
const at = (minute: number) => new Date(minute * 60_000).toISOString();

/** Dựng lại đúng bản xem trước. Lịch, bài hay giờ rảnh đã đổi thì kết quả khác, và không gì được lưu. */
export async function confirmPlan(tx: Tx, { now, hash, ...request }: ConfirmInput): Promise<{ id: string }> {
  const locked = await beginWrite(tx, { plan: true });
  const clockNow = Date.parse(await clock(tx)), seen = Date.parse(now), stale = () => new ApiError("STUDY_PLAN_CHANGED", 409);
  if (seen > clockNow + CLOCK_SLIP_MS || clockNow - seen > MAX_AGE_MS) throw stale();
  const made = await draft(tx, request, now), { result, tree } = made;
  if (made.hash !== hash || result.sessions.some(({ from }) => from * 60_000 <= clockNow)) throw stale();

  const { subjectId, examId, title, startDate, endDate, settings } = request;
  const [{ id }] = await tx<{ id: string }[]>`
    insert into app.study_plans (user_id, subject_id, exam_event_id, title, start_date, end_date, settings)
    values (app.actor_id(), ${subjectId}, ${examId}, ${title}, ${startDate}, ${endDate}, ${tx.json(settings as unknown as postgres.JSONValue)}) returning id`;
  await saveItems(locked, id, subjectId, tree, result, made.input);
  return { id };
}

type TaskValues = { id: string; title: string; description: string | null; priority: string; minutes: number };
type ItemValues = { taskId: string; kind: string; position: number; learnMin: number; practiceMin: number; covers: string[] };

async function saveItems(tx: WriteTx, planId: string, subjectId: string, tree: Tree, { sessions, topics }: StudyResult, input: StudyInput): Promise<void> {
  const fresh: TaskValues[] = [], old: TaskValues[] = [], items: ItemValues[] = [], tasks = new Map<string, string>(), learned = new Set(input.topics.filter(({ learnedOn }) => learnedOn).map(({ id }) => id));
  const amounts = new Map(topics.map((one) => [one.id, one]));
  for (const topic of [...input.topics].sort((a, b) => a.position - b.position)) {
    const lesson = tree.lessons.get(topic.id)!, id = lesson.task?.id ?? randomUUID(), amount = amounts.get(topic.id)!;
    const minutes = minutesOf(sessions.filter(({ topicId }) => topicId === topic.id)) + amount.missingMin;
    tasks.set(topic.id, id);
    if (!learned.has(topic.id)) (lesson.task ? old : fresh).push({ id, title: lesson.name, description: taskText(lesson), priority: lesson.priority, minutes });
    items.push({ taskId: id, kind: "lesson", position: items.length, learnMin: amount.learnMin, practiceMin: amount.practiceMin, covers: [] });
  }
  // Mỗi buổi ôn chung, và buổi ôn tổng, là một task riêng dù được chia thành nhiều phiên.
  const shared = new Map<string, { id: string; sessions: StudySession[] }>(), keyOf = ({ kind, groupIds }: StudySession) => `${kind} ${groupIds.join(" ")}`;
  for (const session of sessions.filter(({ topicId }) => !topicId)) {
    const one = shared.get(keyOf(session)) ?? { id: randomUUID(), sessions: [] };
    one.sessions.push(session);
    shared.set(keyOf(session), one);
  }
  for (const { id, sessions: [first, ...rest] } of shared.values()) {
    const { kind, groupIds } = first!, minutes = minutesOf([first!, ...rest]);
    const title = kind === "final" ? "Ôn tổng" : `Ôn ${groupIds.map((one) => tree.chapters.get(one)!.name).join(", ")}`;
    fresh.push({ id, title: title.slice(0, 200).trim(), description: null, priority: kind === "final" ? "high" : "medium", minutes });
    const covers = input.topics.filter(({ groupId }) => groupIds.includes(groupId)).map((topic) => tasks.get(topic.id)!);
    items.push({ taskId: id, kind: kind === "final" ? "final" : "group", position: items.length, learnMin: minutes, practiceMin: 0, covers });
  }

  await tx`
    insert into app.tasks (id, owner_id, title, description, subject_id, priority, estimated_min, remaining_min)
    select id, app.actor_id(), title, description, ${subjectId}, priority, nullif(minutes, 0), nullif(minutes, 0)
    from jsonb_to_recordset(${tx.json(fresh)}) as r (id uuid, title text, description text, priority text, minutes int)`;
  await tx`
    update app.tasks t set estimated_min = nullif(r.minutes, 0), remaining_min = nullif(r.minutes, 0), version = version + 1, updated_at = now()
    from jsonb_to_recordset(${tx.json(old)}) as r (id uuid, minutes int) where t.id = r.id`;
  await tx`
    update app.topics p set task_id = r.task from jsonb_to_recordset(${tx.json([...tasks].map(([topic, task]) => ({ topic, task })))}) as r (topic uuid, task uuid)
    where p.id = r.topic and p.task_id is distinct from r.task`;
  await tx`
    insert into app.study_plan_items (plan_id, task_id, user_id, kind, position, learn_min, practice_min, covers)
    select ${planId}, "taskId", app.actor_id(), kind, position, "learnMin", "practiceMin", covers
    from jsonb_to_recordset(${tx.json(items)}) as r ("taskId" uuid, kind text, position int, "learnMin" int, "practiceMin" int, covers uuid[])`;
  const blocks = sessions.map((session) => ({
    task: session.topicId ? tasks.get(session.topicId)! : shared.get(keyOf(session))!.id, start: at(session.from), end: at(session.to),
    kind: session.kind === "review" && !session.topicId ? "group" : session.kind,
  }));
  await tx`
    insert into app.time_blocks (user_id, task_id, start_at, end_at, origin, study_plan_id, study_kind)
    select app.actor_id(), task, "start", "end", 'study', ${planId}, kind
    from jsonb_to_recordset(${tx.json(blocks)}) as r (task uuid, "start" timestamptz, "end" timestamptz, kind text)`;
}

// Sửa và dừng ---------------------------------------------------------------------------

/** Chỉ đổi thiết lập. Phiên nào cần dời thì người dùng xem ở đề xuất xếp lại. */
export async function updatePlan(tx: Tx, id: string, version: number, { title, endDate, settings }: PlanPatch): Promise<{ id: string }> {
  const locked = await beginWrite(tx, { plan: false });
  if (endDate) {
    const [plan] = await tx<{ startDate: string; examAt: Date | null; timezone: string }[]>`
      select p.start_date::text as "startDate", f.timezone, (select e.start_at from app.calendar_events e where e.id = p.exam_event_id and e.deleted_at is null) as "examAt"
      from app.study_plans p join app.profiles f on f.id = p.user_id where p.id = ${id} and p.deleted_at is null`;
    if (!plan) throw new ApiError("NOT_FOUND", 404);
    const today = localParts(Date.now(), plan.timezone).date, days = Temporal.PlainDate.from(plan.startDate).until(endDate).days;
    if (endDate < today || days < 0) throw invalid({ endDate: ["Ngày kết thúc phải từ hôm nay trở đi."] });
    if (days >= 370) throw invalid({ endDate: ["Mỗi kế hoạch dài tối đa một năm."] });
    if (plan.examAt && endDate > localParts(plan.examAt.getTime(), plan.timezone).date) throw invalid({ endDate: ["Ngày kết thúc không được sau ngày thi."] });
  }
  const { count } = await tx`
    update app.study_plans set title = ${title ?? tx`title`}, end_date = ${endDate ?? tx`end_date`},
      settings = ${settings ? tx.json(settings as unknown as postgres.JSONValue) : tx`settings`}, version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and state = 'active' and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "study_plans", id);
  return { id };
}

/** Dừng: phiên chưa bắt đầu rời lịch, bài đã học và task của các bài vẫn còn. */
export async function stopPlan(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: true });
  const { count } = await tx`
    update app.study_plans set state = 'archived', version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and state = 'active' and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "study_plans", id);
  await clearPlans(locked, [id]);
}

/** Môn bị xóa: mọi kế hoạch của nó dừng lại. */
export async function stopPlansOf(tx: WriteTx, subjectId: string): Promise<void> {
  const plans = await tx<{ id: string }[]>`
    update app.study_plans set state = 'archived', version = version + 1, updated_at = now()
    where subject_id = ${subjectId} and state = 'active' and deleted_at is null returning id`;
  if (plans.length) await clearPlans(tx, plans.map(({ id }) => id));
}

async function clearPlans(tx: WriteTx, ids: string[]): Promise<void> {
  await tx`
    update app.time_blocks set deleted_at = now(), version = version + 1, updated_at = now()
    where study_plan_id = any (${ids}::uuid[]) and deleted_at is null and (start_at > now() or placement <> 'placed')`;
  // Task của buổi ôn chỉ có nghĩa trong kế hoạch. Đã làm phiên nào thì giữ lại.
  await tx`
    update app.tasks t set deleted_at = now(), version = version + 1, updated_at = now()
    from app.study_plan_items i
    where i.plan_id = any (${ids}::uuid[]) and i.kind <> 'lesson' and t.id = i.task_id and t.status <> 'completed' and t.deleted_at is null
      and not exists (select 1 from app.time_blocks b where b.task_id = t.id and b.deleted_at is null)`;
}

// Mẫu ------------------------------------------------------------------------------------

const MAX_TEMPLATES = 30;
const templateColumns = (tx: Tx) => tx`id, name, settings, version`;

export const listTemplates = async (tx: Tx): Promise<TemplateDTO[]> =>
  [...await tx<TemplateDTO[]>`select ${templateColumns(tx)} from app.study_templates where deleted_at is null order by created_at, id`];

export async function createTemplate(tx: Tx, { name, settings }: NewTemplate): Promise<TemplateDTO> {
  await beginWrite(tx, { plan: false });
  const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from app.study_templates where deleted_at is null`;
  if (count >= MAX_TEMPLATES) throw new ApiError("LIST_LIMIT", 409);
  const [row] = await tx<TemplateDTO[]>`
    insert into app.study_templates (user_id, name, settings) values (app.actor_id(), ${name}, ${tx.json(settings as unknown as postgres.JSONValue)}) returning ${templateColumns(tx)}`;
  return row!;
}

export async function deleteTemplate(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.study_templates set deleted_at = now(), version = version + 1, updated_at = now() where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "study_templates", id);
}
