import { createHash, randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createSemester, createSubject, createTopic } from "@/modules/academic/service";
import { createEvent } from "@/modules/calendar/event-service";
import { createSeries, editSeries } from "@/modules/calendar/series-service";
import { createBlock } from "@/modules/calendar/service";
import { createExam } from "@/modules/exams/service";
import { addManualFocus, startFocus } from "@/modules/focus/service";
import { createGoal, updateGoal } from "@/modules/goals/service";
import { DEFAULT_BANDS } from "@/modules/grades/domain";
import { saveBands, saveGrades } from "@/modules/grades/service";
import { addComment } from "@/modules/hub-tasks/comments";
import { createHubEvent } from "@/modules/hub-tasks/calendar";
import { saveProgress } from "@/modules/guide/service";
import { createFolder, createNote, deleteNote } from "@/modules/notes/service";
import { bodyOf } from "@/modules/notes/domain";
import { addItem, addLink } from "@/modules/hub-tasks/detail";
import { addDependency } from "@/modules/hub-tasks/deps";
import { createLabel } from "@/modules/hub-tasks/labels";
import { createMilestone } from "@/modules/hub-tasks/milestones";
import { completeSprint, createHubTask, createSprint, deleteHubTask, setTaskLabels, startSprint } from "@/modules/hub-tasks/service";
import { finishUpload, startUpload } from "@/modules/hub-tasks/file-service";
import { uploadUrl } from "@/shared/storage";
import { setAvatar, toAvatar } from "@/modules/hubs/avatar";
import { createHub, createInvite, joinHub, withCode } from "@/modules/hubs/service";
import { openVote } from "@/modules/hubs/vote-service";
import { addException, setEffort, updateAvailability } from "@/modules/scheduling/availability";
import { applyPlan, createPlan } from "@/modules/scheduling/service";
import { confirmPlan, createTemplate, previewPlan } from "@/modules/study-plan/service";
import { START_SETTINGS } from "@/modules/study-plan/templates";
import { addChecklistItem, createTask } from "@/modules/tasks/service";
import { addDays, localParts } from "@/shared/time/local";
import { type Tx, withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createProfiles, createUser } from "./helpers";

// B không đọc, không sửa được gì của A, ở MỌI bảng trong schema `app` và MỌI route trong src/app/api/v1.
// Danh sách bảng và route được đọc từ database và thư mục, nên bảng hay route mới mà chưa khai báo ở đây sẽ làm test hỏng.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

/** Có trong mọi tên mà A đặt, để tìm trong câu trả lời gửi cho B. */
const SECRET = `bí-mật-${randomUUID()}`;
const DAY = "2030-01-07"; // thứ Hai
const at = (time: string) => ({ date: DAY, time });
const ids = {} as Record<"studyPlan" | "studyTask" | "studyBlock" | "studyTemplate" | "studied" | "unplanned" | "exception" | "plan" | "otherPlan" | "semester" | "empty" | "subject" | "topic" | "lesson" | "task" | "item" | "block" | "event" | "exam" | "goal" | "series" | "hub" | "soloHub" | "invite" | "vote" | "notice" | "member" | "hubTask" | "file" | "upload" | "freeTask" | "trashedTask" | "sprint" | "oldSprint" | "newSprint" | "label" | "comment" | "link" | "hubItem" | "milestone" | "meeting" | "hubBlock" | "focus" | "focusRunning" | "folder" | "note" | "trashedNote", string>;
let photo: Buffer;
const pdf = Buffer.from("%PDF-1.7");
/** Một kế hoạch học đã xem trước mà chưa lưu, vào một tháng không test nào khác chạm tới. */
let studyDraft: Parameters<typeof previewPlan>[1];
let studySeen: { now: string; hash: string };
let a: string;
let b: string;

/** Một file thật trong kho, gửi theo đúng các bước của trình duyệt. */
async function sent(tx: Parameters<typeof startUpload>[0], taskId: string) {
  return finishUpload(tx, await put(tx, taskId));
}
async function put(tx: Parameters<typeof startUpload>[0], taskId: string) {
  const { object } = await startUpload(tx, { taskId }, { name: `${SECRET}.pdf`, size: pdf.length });
  await fetch((await uploadUrl(object))!, { method: "PUT", body: new Uint8Array(pdf) });
  return object;
}

beforeAll(async () => {
  photo = await sharp({ create: { width: 300, height: 300, channels: 3, background: "red" } }).png().toBuffer();
  [a, b] = (await Promise.all([createUser(), createUser()])).map((user) => user.id);
  await withActor(a, async (tx) => {
    const subject = await createSubject(tx, { newSemester: { name: SECRET }, name: SECRET, color: "courses" });
    const task = await createTask(tx, { title: SECRET, subjectId: subject.id, due: { date: DAY } });
    const { series: [series] } = await createSeries(tx, {
      title: SECRET, kind: "class", subjectId: subject.id,
      sessions: [{ weekday: 1, localStart: "08:00", localEnd: "09:00", startDate: DAY, endDate: "2030-03-04", intervalWeeks: 1 }],
    });
    await editSeries(tx, series.id, { version: series.version, scope: "one", occurrenceDate: DAY, patch: { location: SECRET } });
    // Cho Dashboard: hôm nay phải có gì đó của A, kể cả khi test chạy qua nửa đêm.
    const { date: today } = localParts(Date.now(), "Asia/Ho_Chi_Minh");
    await createEvent(tx, { title: SECRET, kind: "other", start: { date: today, time: "00:00" }, end: { date: addDays(today, 1), time: "23:59" } });
    Object.assign(ids, {
      semester: subject.semesterId,
      empty: (await createSemester(tx, { name: `${SECRET} trống` })).id,
      subject: subject.id,
      topic: (await createTopic(tx, { subjectId: subject.id, name: SECRET })).id,
      task: task.id,
      item: (await addChecklistItem(tx, task.id, SECRET)).checklist[0].id,
      block: (await createBlock(tx, { taskId: task.id, start: at("10:00"), end: at("11:00") })).id,
      event: (await createEvent(tx, { title: SECRET, kind: "other", start: at("13:00"), end: at("14:00") })).id,
      series: series.id,
      exam: (await createExam(tx, { title: SECRET, subjectId: subject.id, start: at("16:00"), durationMin: 60 })).id,
      goal: (await createGoal(tx, { title: SECRET, period: "week", dueOn: DAY, subjectIds: [subject.id], taskIds: [task.id] })).id,
    });
    ids.lesson = (await createTopic(tx, { subjectId: subject.id, name: SECRET, needs: [ids.topic] })).id;
    await updateGoal(tx, ids.goal, 1, { topicIds: [ids.topic] });
    ids.focus = (await addManualFocus(tx, { date: "2024-01-08", time: "09:00", minutes: 30, taskId: task.id })).id;
    ids.focusRunning = (await startFocus(tx, { mode: "stopwatch", taskId: task.id })).id;
    ids.folder = (await createFolder(tx, { name: SECRET })).id;
    ids.note = (await createNote(tx, { body: bodyOf(SECRET), folderId: ids.folder })).id;
    ids.trashedNote = (await createNote(tx, { body: bodyOf(SECRET), folderId: null })).id;
    await deleteNote(tx, ids.trashedNote, 1);
    await saveProgress(tx, "lam-quen", { version: 1, step: 1, status: "started" });
    await saveGrades(tx, subject.id, subject.version, { mode: "parts", parts: [{ name: SECRET, weight: 100, score: 9 }] });
    await saveBands(tx, 1, { bands: DEFAULT_BANDS });
  });
  // Hai người khác vào Hub của A, để A có thông báo và mở được biểu quyết đưa một người ra.
  const others = await createProfiles(["Người khác", "Người khác nữa"]);
  const [hub, soloHub, invite] = await withActor(a, async (tx) => {
    const { id } = await createHub(tx, { name: SECRET, color: "hub" });
    return [id, (await createHub(tx, { name: `${SECRET} một mình`, color: "hub" })).id, await createInvite(tx, id, 7)] as const;
  });
  const { code } = await withCode(a, hub, invite);
  for (const one of others) await withActor(one, (tx) => joinHub(tx, code!));
  const vote = await withActor(a, (tx) => openVote(tx, hub, { action: "delete_hub" }));
  const work = await withActor(a, async (tx) => {
    const sprint = (name: string) => createSprint(tx, hub, { name, startOn: DAY, endOn: DAY });
    const [old, running, next] = [await sprint(`${SECRET} cũ`), await sprint(SECRET), await sprint(`${SECRET} sau`)];
    await startSprint(tx, old.id);
    await completeSprint(tx, old.id, null);
    const assignees = [{ userId: a, isPrimary: true }];
    const [task, trashed] = [await createHubTask(tx, hub, { title: SECRET, assignees }), await createHubTask(tx, hub, { title: SECRET })];
    await createHubTask(tx, hub, { title: SECRET, assignees }); // chưa có phiên nào
    await deleteHubTask(tx, trashed.id, 1);
    const free = await createHubTask(tx, hub, { title: SECRET, sprintId: next.id });
    await addDependency(tx, task.id, free.id);
    const label = await createLabel(tx, hub, { name: "bí-mật", color: "hub" });
    await setTaskLabels(tx, task.id, 1, [label.id]);
    await setAvatar(tx, hub, 1, await toAvatar(photo));
    return {
      label: label.id, comment: (await addComment(tx, task.id, SECRET)).id, hubItem: (await addItem(tx, task.id, SECRET)).id,
      file: (await sent(tx, task.id)).id,
      upload: await put(tx, task.id), // đã gửi vào kho, chờ xác nhận
      link: (await addLink(tx, task.id, { url: `https://a.vn/${SECRET}`, title: SECRET })).id,
      milestone: (await createMilestone(tx, hub, { title: SECRET, dueOn: DAY })).id,
      meeting: (await createHubEvent(tx, hub, { title: SECRET, start: at("20:00"), end: at("21:00"), location: SECRET })).id,
      hubBlock: (await createBlock(tx, { hubTaskId: task.id, start: at("18:00"), end: at("19:00") })).id,
      hubTask: task.id, freeTask: free.id, trashedTask: trashed.id, sprint: running.id, oldSprint: old.id, newSprint: next.id,
    };
  });
  await admin`insert into app.sign_in_fails (key) values (${a})`;
  Object.assign(ids, work);
  const [notice] = await admin`select id from app.notifications where user_id = ${a}`;
  // Một lần xếp lịch đã áp dụng, và hai đề xuất đang chờ. Không lệnh nào sau đây được đổi lịch của A, nếu không đề xuất thành cũ.
  const seen = async (tx: Tx) => { const { now, hash } = await previewPlan(tx, studyDraft); return { now, hash }; };
  await withActor(a, async (tx) => {
    const { date: today } = localParts(Date.now(), "Asia/Ho_Chi_Minh");
    const week = { trigger: "optimize_range", from: today, to: addDays(today, 6) } as const;
    await updateAvailability(tx, 1, { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "06:00", localEnd: "20:00", kind: "available" })) });
    [ids.studied, ids.unplanned] = [(await createTopic(tx, { subjectId: ids.subject, name: SECRET })).id, (await createTopic(tx, { subjectId: ids.subject, name: SECRET })).id];
    studyDraft = { subjectId: ids.subject, examId: null, title: SECRET, startDate: "2030-03-11", endDate: "2030-03-24", lessonIds: [ids.studied], minutes: [], settings: START_SETTINGS };
    ids.studyPlan = (await confirmPlan(tx, { ...studyDraft, ...await seen(tx) })).id;
    ids.studyTemplate = (await createTemplate(tx, { name: SECRET, settings: START_SETTINGS })).id;
    const [first] = await tx<{ id: string; task: string }[]>`
      select b.id, b.task_id as task from app.time_blocks b join app.topics p on p.task_id = b.task_id where p.id = ${ids.studied} order by b.start_at limit 1`;
    [ids.studyBlock, ids.studyTask] = [first.id, first.task];
    // Như thể phiên này vừa hết giờ và đang chờ trả lời.
    await tx`update app.time_blocks set start_at = now() - interval '2 hours', end_at = now() - interval '1 hour' where id = ${first.id}`;
    studyDraft = { ...studyDraft, lessonIds: [ids.unplanned] };
    studySeen = await seen(tx);
    ids.exception = (await addException(tx, { kind: "busy", date: DAY })).exceptions[0].id;
    await setEffort(tx, work.hubTask, 30);
    await createTask(tx, { title: SECRET, estimatedMin: 60 });
    await applyPlan(tx, (await createPlan(tx, week)).id, {});
    await createTask(tx, { title: SECRET, estimatedMin: 60 });
    ids.plan = (await createPlan(tx, week)).id;
    ids.otherPlan = (await createPlan(tx, week)).id;
  });
  Object.assign(ids, { hub, soloHub, invite: invite.id, vote: vote.id, notice: notice.id, member: others[0] });
  // Hẹn thật xa để không tiến trình nào chạy nó.
  await admin`select app.add_job('test_isolation', ${a}, ${admin.json({ user: a })}, '2100-01-01')`;
  // Lệnh ghi qua route để A có một dòng trong idempotency_keys.
  expect((await call(a, "POST", "/semesters", { name: SECRET })).status).toBe(200);
});
afterAll(async () => {
  await admin`delete from app.jobs where job_type = 'test_isolation' and dedup_key = ${a}`;
  await admin`delete from app.sign_in_fails where key = ${a}`;
  await cleanup();
});

// Database ----------------------------------------------------------------------

const TABLES = [
  ...(await admin<{ name: string; safe: boolean }[]>`
    select relname as name, relrowsecurity and relforcerowsecurity as safe
    from pg_class where relnamespace = 'app'::regnamespace and relkind in ('r', 'p') order by 1`),
];

/** Mọi dòng của A, đọc bằng superuser. */
const rowsOfA = async (table: string) =>
  (await admin<{ row: Record<string, unknown> }[]>`
    select to_jsonb(t) as row from app.${admin(table)} t
    where to_jsonb(t)::text like any(${[`%${a}%`, `%${ids.task}%`, `%${ids.hub}%`]}) order by to_jsonb(t)::text`).map(({ row }) => row);

async function digest(): Promise<string> {
  const rows = [];
  for (const { name } of TABLES) rows.push(await rowsOfA(name));
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

/** Chạy như B rồi luôn hoàn tác. Trả số dòng bị tác động, hoặc mã lỗi của Postgres. */
async function asB(run: (tx: Tx) => Promise<{ count: number }>): Promise<number | string> {
  let result: number | string = "không chạy";
  const undo = new Error("hoàn tác");
  await withActor(b, async (tx) => {
    result = (await run(tx)).count;
    throw undo;
  }).catch((error) => {
    if (error !== undo) result = error.code ?? String(error);
  });
  return result;
}
const DENIED = "42501"; // thiếu quyền, hoặc RLS từ chối dòng mới

// Ba bảng không thuộc về người dùng nào của app: app_runtime không được đọc cả bảng, chứ không chỉ các dòng của người khác.
const CLOSED = ["jobs", "hub_uploads", "sign_in_fails"];

describe.each(TABLES)("bảng $name", ({ name, safe }) => {
  // B có đúng một dòng của chính mình ở hai bảng này, do database tạo cùng tài khoản.
  const own = ["profiles", "user_state"].includes(name) ? 1 : 0;

  it("bật và ép RLS, và A có dữ liệu để thử", async () => {
    expect(safe).toBe(true);
    expect((await rowsOfA(name)).length, `Thêm dữ liệu của A cho bảng ${name} trong beforeAll`).toBeGreaterThan(0);
  });

  it("B không thấy, không sửa, không xóa được dòng nào của A", async () => {
    expect(await asB((tx) => tx`select 1 from app.${tx(name)}`)).toBe(CLOSED.includes(name) ? DENIED : own);
    expect([0, DENIED]).toContain(await asB((tx) => tx`delete from app.${tx(name)}`));
    const columns = await admin<{ column: string }[]>`
      select column_name as column from information_schema.column_privileges
      where table_schema = 'app' and table_name = ${name} and grantee = 'app_runtime' and privilege_type = 'UPDATE'`;
    for (const { column } of columns) {
      expect(await asB((tx) => tx`update app.${tx(name)} set ${tx(column)} = ${tx(column)}`), column).toBe(own);
    }
  });

  it("B không ghi được dòng đứng tên A", async () => {
    const columns = await admin<{ column: string }[]>`
      select column_name as column from information_schema.columns
      where table_schema = 'app' and table_name = ${name} and is_generated = 'NEVER'`;
    const names = columns.map(({ column }) => column);
    const [row] = await rowsOfA(name);
    const result = await asB((tx) => tx`
      insert into app.${tx(name)} (${tx(names)})
      select ${tx(names)} from jsonb_populate_record(null::app.${tx(name)}, ${tx.json(row as never)})`);
    expect(result).toBe(DENIED);
  });
});

// API ---------------------------------------------------------------------------

const API = fileURLToPath(new URL("../../src/app/api/v1", import.meta.url));
const FILES = readdirSync(API, { recursive: true, encoding: "utf8" })
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => file.endsWith("/route.ts"));
const HANDLERS = new Map<string, RouteHandler>();
for (const file of FILES) {
  const module = (await import(/* @vite-ignore */ `${API}/${file}`)) as Record<string, RouteHandler>;
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    if (module[method]) HANDLERS.set(`${method} /${file.slice(0, -"/route.ts".length)}`, module[method]);
  }
}

type Target = { params?: Record<string, string>; version?: number; query?: string };
async function call(user: string, method: string, path: string, body?: unknown, { params = {}, version, query = "" }: Target = {}) {
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  if (body === pdf) headers.set("x-file-name", "x.pdf");
  const url = `http://studyos.test/api/v1${path.replace(/\[(\w+)\]/g, (_, key) => params[key])}${query}`;
  const request = new Request(url, { method, headers, body: body === undefined || body instanceof Uint8Array ? (body as BodyInit | undefined) : JSON.stringify(body) });
  const response = await actor.run(user, () => HANDLERS.get(`${method} ${path}`)!(request, { params: Promise.resolve(params) }));
  return { status: response.status, text: await response.text() };
}

/** Không nhận mã hay tên của ai khác: chỉ làm việc với phiên đang gọi. Có test riêng trong auth.test.ts và sync.test.ts. */
const OWN_SESSION = [
  "POST /auth/change-password", "POST /auth/recover", "POST /auth/reset", "POST /auth/sign-in", "POST /auth/sign-out",
  "GET /sync/token"];

/** Quyền nằm ở mã mời: ai có mã đúng thì được vào. hubs.test.ts thử mọi loại mã hỏng. */
const BY_CODE = ["POST /hubs/join", "POST /hubs/join/preview"];

/** Đọc danh sách, hoặc sửa hồ sơ của chính người gọi: câu trả lời cho B không được có gì của A. */
const RANGE = `?from=${DAY}&to=${DAY}`;
const LISTS: Record<string, string> = {
  "GET /calendar": RANGE, "GET /calendar/unscheduled": "", "GET /calendar/day": "?date=2030-01-07", "GET /dashboard": "", "GET /event-series": "", "GET /events": RANGE, "GET /exams": "", "GET /focus/current": "", "GET /focus/hub-tasks": "", "GET /focus/sessions": "?from=2024-01-08&to=2024-01-08", "GET /goals": "", "GET /grades": "", "GET /grades/bands": "", "GET /hubs": "", "GET /guides/progress": "", "GET /insights": "?date=2024-01-08", "GET /me": "",
  "GET /notifications": "", "GET /notes": "?folder=trash", "GET /note-folders": "",
  "GET /availability": "", "GET /schedule-plans": "", "GET /schedule-warnings": "",
  "GET /semesters": "", "GET /subjects": "?includeArchived=true", "GET /subjects/overview": "", "GET /sync/state": "", "GET /tasks": "", "GET /time-blocks": RANGE,
  "GET /study-plans": "", "GET /study-plans/pending": "", "GET /study-templates": "",
};

/** Lệnh nhắm vào một dòng của A, hoặc gắn dữ liệu mới vào nó. Thứ tự này cũng là thứ tự A chạy ở test cuối. */
type Case = { params?: () => Record<string, string>; table?: string; body?: () => unknown; query?: () => string };
const one = (id: keyof typeof ids, table: string, body?: () => unknown): Case => ({ params: () => ({ id: ids[id] }), table, body });
const TARGETS: Record<string, Case> = {
  // Đứng đầu, vì các lệnh sau đổi lịch của A và làm đề xuất thành cũ.
  "GET /schedule-plans/[id]": one("plan", "schedule_plans"),
  "POST /schedule-plans/[id]/reject": { params: () => ({ id: ids.otherPlan }) },
  "POST /schedule-plans/[id]/apply": { params: () => ({ id: ids.plan }), body: () => ({}) },
  "POST /schedule-plans/[id]/undo": { params: () => ({ id: ids.plan }) },
  "POST /schedule-plans": { body: () => ({ trigger: "prioritize_task", taskId: ids.task, target: "asap" }) },
  "POST /study-plans/preview": { body: () => studyDraft },
  "POST /study-plans": { body: () => ({ ...studyDraft, ...studySeen }) },
  "GET /study-plans/[id]": one("studyPlan", "study_plans"),
  "PATCH /study-plans/[id]": one("studyPlan", "study_plans", () => ({ title: "x" })),
  "PATCH /study-plans/[id]/items/[taskId]": { params: () => ({ id: ids.studyPlan, taskId: ids.studyTask }), body: () => ({ mastered: true }) },
  "POST /time-blocks/[id]/outcome": one("studyBlock", "time_blocks", () => ({ outcome: "done" })),
  "DELETE /study-plans/[id]": one("studyPlan", "study_plans"),
  "DELETE /study-templates/[id]": one("studyTemplate", "study_templates"),
  "GET /hub-tasks/[id]/effort": { params: () => ({ id: ids.hubTask }) },
  "PUT /hub-tasks/[id]/effort": { params: () => ({ id: ids.hubTask }), body: () => ({ remainingMin: 10 }) },
  "DELETE /availability/exceptions/[id]": { params: () => ({ id: ids.exception }) },
  "GET /semesters/[id]": one("semester", "semesters"),
  "GET /subjects/[id]": one("subject", "subjects"),
  "GET /topics/[id]": one("topic", "topics"),
  "GET /tasks/[id]": one("task", "tasks"),
  "GET /time-blocks/[id]": one("block", "time_blocks"),
  "GET /events/[id]": one("event", "calendar_events"),
  "GET /event-series/[id]": one("series", "event_series"),
  "GET /exams/[id]": one("exam", "calendar_events"),
  "GET /goals/[id]": one("goal", "goals"),
  "GET /notes/[id]": one("note", "notes"),
  "GET /subjects/[id]/grades": one("subject", "subjects"),
  "GET /hubs/[id]": one("hub", "hubs"),
  "GET /hubs/[id]/members": one("hub", "hubs"),
  "GET /hubs/[id]/invites": one("hub", "hubs"),
  "GET /hubs/[id]/activity": one("hub", "hubs"),
  "GET /hubs/[id]/votes": one("hub", "hubs"),
  "GET /hubs/[id]/work": one("hub", "hubs"),
  "GET /hubs/[id]/busy-days": one("hub", "hubs"),
  "GET /hubs/[id]/trash": one("hub", "hubs"),
  "GET /hubs/[id]/overview": one("hub", "hubs"),
  "GET /hubs/[id]/docs": one("hub", "hubs"),
  "GET /hub-files/[id]": { params: () => ({ id: ids.file }) },
  "GET /hubs/[id]/avatar": one("hub", "hubs"),
  "GET /hubs/[id]/calendar": { ...one("hub", "hubs"), query: () => RANGE },
  "GET /hubs/[id]/insight": { ...one("hub", "hubs"), query: () => `?sprintId=${ids.oldSprint}` },
  "GET /hub-events/[id]": one("meeting", "hub_events"),
  "GET /hub-tasks/[id]": one("hubTask", "hub_tasks"),
  "GET /topics": { query: () => `?subjectId=${ids.subject}` },
  "POST /subjects": { body: () => ({ semesterId: ids.semester, name: "x", color: "tasks" }) },
  "POST /topics": { body: () => ({ subjectId: ids.subject, name: "x" }) },
  "POST /topics/paste": { body: () => ({ subjectId: ids.subject, text: "x" }) },
  "POST /topics/[id]/duplicate": { params: () => ({ id: ids.topic }) },
  "POST /topics/[id]/task": { params: () => ({ id: ids.topic }), body: () => ({}) },
  "POST /topics/[id]/move": one("lesson", "topics", () => ({ parentId: null, index: 1 })),
  "POST /tasks": { body: () => ({ title: "x", subjectId: ids.subject }) },
  "POST /time-blocks": { body: () => ({ taskId: ids.task, start: at("15:00"), end: at("16:00") }) },
  "POST /events": { body: () => ({ title: "x", kind: "other", subjectId: ids.subject, start: at("15:00"), end: at("16:00") }) },
  "POST /exams": { body: () => ({ title: "x", subjectId: ids.subject, start: at("15:00"), durationMin: 60 }) },
  "POST /goals": { body: () => ({ title: "x", period: "week", dueOn: DAY, subjectIds: [ids.subject], taskIds: [ids.task] }) },
  "POST /notes": { body: () => ({ body: bodyOf("x"), folderId: ids.folder }) },
  "POST /event-series": {
    body: () => ({
      title: "x", kind: "class", subjectId: ids.subject,
      sessions: [{ weekday: 2, localStart: "08:00", localEnd: "09:00", startDate: DAY, endDate: "2030-02-04", intervalWeeks: 1 }],
    }),
  },
  "POST /focus/manual": { body: () => ({ date: "2024-01-09", time: "09:00", minutes: 30, taskId: ids.task }) },
  "PATCH /focus/sessions/[id]": one("focus", "focus_sessions", () => ({ minutes: 20 })),
  "DELETE /focus/sessions/[id]": one("focus", "focus_sessions"),
  "POST /focus/sessions/[id]/action": one("focusRunning", "focus_sessions", () => ({ action: "cancel" })),
  "POST /focus/sessions": { body: () => ({ mode: "stopwatch", taskId: ids.task }) },
  "POST /tasks/[id]/checklist": { params: () => ({ id: ids.task }), body: () => ({ title: "x" }) },
  "PATCH /tasks/[id]/checklist/[itemId]": { params: () => ({ id: ids.task, itemId: ids.item }), body: () => ({ checked: true }) },
  "DELETE /tasks/[id]/checklist/[itemId]": { params: () => ({ id: ids.task, itemId: ids.item }) },
  "PATCH /semesters/[id]": one("semester", "semesters", () => ({ name: "x" })),
  "PATCH /subjects/[id]": one("subject", "subjects", () => ({ name: "x" })),
  "PATCH /topics/[id]": one("topic", "topics", () => ({ name: "x" })),
  "PATCH /tasks/[id]": one("task", "tasks", () => ({ title: "x" })),
  "PATCH /time-blocks/[id]": one("block", "time_blocks", () => ({ locked: true })),
  "PATCH /events/[id]": one("event", "calendar_events", () => ({ title: "x" })),
  "PATCH /exams/[id]": one("exam", "calendar_events", () => ({ durationMin: 30 })),
  "PATCH /goals/[id]": one("goal", "goals", () => ({ title: "x" })),
  "PATCH /notes/[id]": one("note", "notes", () => ({ pinned: true })),
  "POST /notes/[id]/restore": { params: () => ({ id: ids.trashedNote }) },
  "PATCH /note-folders/[id]": one("folder", "note_folders", () => ({ name: "x" })),
  "PUT /subjects/[id]/grades": one("subject", "subjects", () => ({ mode: "parts", parts: [] })),
  "PATCH /event-series/[id]": one("series", "event_series", () => ({ scope: "all", patch: { title: "x" } })),
  "POST /tasks/[id]/transition": one("task", "tasks", () => ({ to: "in_progress" })),
  "PATCH /hubs/[id]": one("hub", "hubs", () => ({ name: "x" })),
  "POST /hubs/[id]/invites": { params: () => ({ id: ids.hub }), body: () => ({ days: 1 }) },
  "PUT /votes/[id]/ballot": { params: () => ({ id: ids.vote }), body: () => ({ choice: "yes" }) },
  "POST /votes/[id]/cancel": { params: () => ({ id: ids.vote }) },
  "POST /hubs/[id]/votes": { params: () => ({ id: ids.hub }), body: () => ({ action: "remove_member", targetUserId: ids.member }) },
  "POST /hubs/[id]/tasks": { params: () => ({ id: ids.hub }), body: () => ({ title: "x" }) },
  "POST /hubs/[id]/sprints": { params: () => ({ id: ids.hub }), body: () => ({ name: "x", startOn: DAY, endOn: DAY }) },
  "PUT /hubs/[id]/avatar": one("hub", "hubs", () => photo),
  "DELETE /hubs/[id]/avatar": one("hub", "hubs"),
  "POST /hubs/[id]/labels": { params: () => ({ id: ids.hub }), body: () => ({ name: "x", color: "hub" }) },
  "PATCH /hub-labels/[id]": one("label", "hub_labels", () => ({ name: "y" })),
  "PUT /hub-tasks/[id]/labels": one("hubTask", "hub_tasks", () => ({ labelIds: [] })),
  "DELETE /hub-labels/[id]": one("label", "hub_labels"),
  "POST /hub-tasks/[id]/comments": { params: () => ({ id: ids.hubTask }), body: () => ({ body: "x" }) },
  "PATCH /hub-comments/[id]": one("comment", "hub_comments", () => ({ body: "x" })),
  "DELETE /hub-comments/[id]": one("comment", "hub_comments"),
  "POST /hub-tasks/[id]/links": { params: () => ({ id: ids.hubTask }), body: () => ({ url: "https://a.vn", title: "x" }) },
  "POST /hubs/[id]/links": { params: () => ({ id: ids.hub }), body: () => ({ url: "https://a.vn", title: "x" }) },
  "POST /hubs/[id]/files": { params: () => ({ id: ids.hub }), body: () => ({ name: "x.pdf", size: 4 }) },
  "POST /hub-tasks/[id]/files": { params: () => ({ id: ids.hubTask }), body: () => ({ name: "x.pdf", size: 4 }) },
  "POST /hub-uploads/[id]": { params: () => ({ id: ids.upload }) },
  "DELETE /hub-files/[id]": { params: () => ({ id: ids.file }) },
  "DELETE /hub-links/[id]": { params: () => ({ id: ids.link }) },
  "POST /hub-tasks/[id]/checklist": { params: () => ({ id: ids.hubTask }), body: () => ({ title: "x" }) },
  "PATCH /hub-checklist/[id]": { params: () => ({ id: ids.hubItem }), body: () => ({ done: true, before: null }) },
  "DELETE /hub-checklist/[id]": { params: () => ({ id: ids.hubItem }) },
  "DELETE /hub-tasks/[id]/deps": { params: () => ({ id: ids.hubTask }), body: () => ({ waitsFor: ids.freeTask }) },
  "POST /hub-tasks/[id]/deps": { params: () => ({ id: ids.hubTask }), body: () => ({ waitsFor: ids.freeTask }) },
  "PUT /sprints/[id]/retro": one("oldSprint", "sprints", () => ({ good: "x", bad: "", next: "" })),
  "POST /hubs/[id]/milestones": { params: () => ({ id: ids.hub }), body: () => ({ title: "x", dueOn: DAY }) },
  "POST /hubs/[id]/events": { params: () => ({ id: ids.hub }), body: () => ({ title: "x", start: at("20:00"), end: at("21:00") }) },
  "PATCH /hub-events/[id]": one("meeting", "hub_events", () => ({ title: "x" })),
  "DELETE /hub-events/[id]": one("meeting", "hub_events"),
  "PATCH /milestones/[id]": one("milestone", "milestones", () => ({ done: true })),
  "DELETE /milestones/[id]": one("milestone", "milestones"),
  "PATCH /hub-tasks/[id]": one("hubTask", "hub_tasks", () => ({ title: "x" })),
  "POST /hub-tasks/[id]/move": { params: () => ({ id: ids.hubTask }), body: () => ({ status: "review", before: null }) },
  "PUT /hub-tasks/[id]/part": { params: () => ({ id: ids.hubTask }), body: () => ({ done: true }) },
  "POST /hub-tasks/[id]/restore": { params: () => ({ id: ids.trashedTask }) },
  "DELETE /hub-tasks/[id]": one("hubTask", "hub_tasks"),
  "PATCH /sprints/[id]": one("sprint", "sprints", () => ({ name: "x" })),
  "POST /sprints/[id]/start": { params: () => ({ id: ids.sprint }) },
  "POST /sprints/[id]/complete": { params: () => ({ id: ids.sprint }), body: () => ({ moveTo: null }) },
  "POST /sprints/[id]/reopen": { params: () => ({ id: ids.oldSprint }) },
  "DELETE /sprints/[id]": one("newSprint", "sprints"),
  "DELETE /hubs/[id]/invites/[inviteId]": { params: () => ({ id: ids.hub, inviteId: ids.invite }) },
  "POST /hubs/[id]/leave": { params: () => ({ id: ids.soloHub }) },
  "POST /hubs/[id]/restore": { params: () => ({ id: ids.soloHub }) },
  "DELETE /time-blocks/[id]": one("block", "time_blocks"),
  "DELETE /events/[id]": one("event", "calendar_events"),
  "DELETE /exams/[id]": one("exam", "calendar_events"),
  "DELETE /goals/[id]": one("goal", "goals"),
  "DELETE /notes/[id]": one("note", "notes"),
  "DELETE /note-folders/[id]": one("folder", "note_folders"),
  "DELETE /event-series/[id]": one("series", "event_series", () => ({ scope: "all" })),
  "DELETE /tasks/[id]": one("task", "tasks"),
  "DELETE /topics/[id]": one("topic", "topics"),
  "DELETE /subjects/[id]": one("subject", "subjects"),
  "DELETE /semesters/[id]": one("empty", "semesters"),
};

async function hit(user: string, name: string) {
  const [method, path] = name.split(" ");
  const { params, table, body, query } = TARGETS[name];
  const target = params?.();
  // Dùng đúng phiên bản hiện tại, để thứ duy nhất chặn B là quyền chứ không phải bản cũ.
  const [row] = table && method !== "GET" ? await admin`select version from app.${admin(table)} where id = ${target!.id}` : [];
  return call(user, method, path, body?.(), { params: target, version: row && Number(row.version), query: query?.() });
}

describe("API", () => {
  it("mọi route đều được khai báo ở đây", () => {
    // Tạo học kỳ, tạo Hub không trỏ tới dòng nào có sẵn; PATCH /me và đánh dấu đã đọc được thử riêng bên dưới.
    const declared = [...OWN_SESSION, ...BY_CODE, ...Object.keys(LISTS), ...Object.keys(TARGETS),
      "POST /semesters", "POST /hubs", "PATCH /me", "PATCH /availability", "POST /availability/exceptions", "PUT /grades/bands", "POST /notifications/read", "POST /note-folders", "POST /study-templates", "PUT /guides/[id]/progress"];
    expect([...HANDLERS.keys()].sort()).toEqual(declared.sort());
  });

  it.each(Object.entries(LISTS))("%s không trả gì của A cho B", async (name, query) => {
    const [method, path] = name.split(" ");
    const [forA, forB] = [await call(a, method, path, undefined, { query }), await call(b, method, path, undefined, { query })];
    expect([forA.status, forB.status]).toEqual([200, 200]);
    // /subjects/overview chỉ trả mã môn và các con số, không có tên.
    if (!["GET /me", "GET /sync/state", "GET /grades/bands", "GET /guides/progress", "GET /availability", "GET /schedule-plans", "GET /schedule-warnings"].includes(name)) expect(forA.text).toContain(name === "GET /subjects/overview" ? ids.subject : SECRET);
    for (const secret of [SECRET, a, ...Object.values(ids)]) expect(forB.text).not.toContain(secret);
  });

  it("B thử mọi lệnh lên dữ liệu của A: bị từ chối, và không dòng nào của A thay đổi", async () => {
    const before = await digest();
    const answers: Record<string, number> = {};
    for (const name of Object.keys(TARGETS)) {
      const { status, text } = await hit(b, name);
      answers[name] = status;
      expect(text).not.toContain(SECRET);
      // Lọc theo môn của A cho danh sách rỗng, giống hệt lọc theo một môn không tồn tại.
      if (name === "GET /topics") expect(JSON.parse(text).data).toEqual([]);
    }
    // 422 khi mã của A nằm trong nội dung gửi lên: giống hệt một mã không tồn tại.
    const refused = Object.entries(answers).filter(([name, status]) => name !== "GET /topics" && status !== 404 && status !== 422);
    expect(refused).toEqual([]);
    expect((await call(b, "PATCH", "/me", { displayName: "B" }, { version: 1 })).status).toBe(200);
    expect((await call(b, "PATCH", "/availability", { rules: [] }, { version: 2 })).status).toBe(200);
    expect((await call(b, "POST", "/availability/exceptions", { kind: "busy", date: DAY })).status).toBe(200);
    expect((await call(b, "PUT", "/grades/bands", { bands: [{ label: "B", min: 1 }] }, { version: 1 })).status).toBe(200);
    // Mã thông báo của A được bỏ qua, giống hệt một mã không tồn tại.
    for (const id of [ids.notice, randomUUID()]) {
      const { status, text } = await call(b, "POST", "/notifications/read", { ids: [id] });
      expect([status, JSON.parse(text).data]).toEqual([200, { unread: 0 }]);
    }
    expect(await digest()).toBe(before);
  });

  it("chính các lệnh đó chạy được với A, nên B bị chặn vì quyền chứ không vì lệnh sai", async () => {
    for (const name of Object.keys(TARGETS)) {
      if (name === "DELETE /tasks/[id]/checklist/[itemId]") expect((await hit(a, "GET /tasks/[id]")).text).toContain(ids.item);
      expect((await hit(a, name)).status, name).toBe(name === "GET /hub-files/[id]" ? 303 : 200); // file nằm trong kho
    }
  }, 20_000); // hơn một trăm lệnh, chạy lần lượt
});
