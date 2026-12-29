import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import * as availability from "@/app/api/v1/availability/route";
import * as calendarRoute from "@/app/api/v1/calendar/route";
import * as events from "@/app/api/v1/events/route";
import * as exams from "@/app/api/v1/exams/route";
import * as apply from "@/app/api/v1/schedule-plans/[id]/apply/route";
import * as proposal from "@/app/api/v1/schedule-plans/[id]/route";
import * as undo from "@/app/api/v1/schedule-plans/[id]/undo/route";
import * as proposals from "@/app/api/v1/schedule-plans/route";
import * as studyPlan from "@/app/api/v1/study-plans/[id]/route";
import * as pendingRoute from "@/app/api/v1/study-plans/pending/route";
import * as preview from "@/app/api/v1/study-plans/preview/route";
import * as studyPlans from "@/app/api/v1/study-plans/route";
import * as template from "@/app/api/v1/study-templates/[id]/route";
import * as templates from "@/app/api/v1/study-templates/route";
import * as subject from "@/app/api/v1/subjects/[id]/route";
import * as subjects from "@/app/api/v1/subjects/route";
import * as task from "@/app/api/v1/tasks/[id]/route";
import * as transition from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasks from "@/app/api/v1/tasks/route";
import * as outcome from "@/app/api/v1/time-blocks/[id]/outcome/route";
import * as block from "@/app/api/v1/time-blocks/[id]/route";
import * as topic from "@/app/api/v1/topics/[id]/route";
import * as paste from "@/app/api/v1/topics/paste/route";
import type { TopicDTO } from "@/modules/academic/tree";
import type { PlanDTO } from "@/modules/scheduling/dto";
import type { PreviewDTO, SessionDTO, StudyPlanDTO } from "@/modules/study-plan/domain";
import type { StudyPlanSettings } from "@/modules/study-plan/schema";
import { START_SETTINGS } from "@/modules/study-plan/templates";
import { setMastered } from "@/modules/study-plan/track";
import { withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

// Kế hoạch học: xem trước, lưu, trả lời sau phiên, xếp lại và hoàn tác, chạy qua route thật.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, {
  "/availability": availability, "/calendar": calendarRoute, "/events": events, "/exams": exams, "/schedule-plans": proposals, "/schedule-plans/:id": proposal, "/schedule-plans/:id/apply": apply,
  "/schedule-plans/:id/undo": undo, "/study-plans": studyPlans, "/study-plans/preview": preview, "/study-plans/pending": pendingRoute, "/study-plans/:id": studyPlan,
  "/study-templates": templates, "/study-templates/:id": template, "/subjects": subjects, "/subjects/:id": subject, "/tasks": tasks, "/tasks/:id": task,
  "/tasks/:id/transition": transition, "/time-blocks/:id": block, "/time-blocks/:id/outcome": outcome, "/topics/:id": topic, "/topics/paste": paste,
} as never);
afterAll(cleanup);

const ZONE = "Asia/Ho_Chi_Minh", CHANGED = failure(409, "STUDY_PLAN_CHANGED");
const day = (n: number) => addDays(localParts(Date.now(), ZONE).date, n);
const SETTINGS: StudyPlanSettings = {
  ...START_SETTINGS, dailyMin: [120, 120, 120, 120, 120, 120, 120], frames: [], sessionMin: 60, breakMin: 0, bufferPct: 0, paceDays: null, paceGoalMin: null, early: true,
  finishFirst: true, splitDays: false, shareDays: true, practicePct: 0, reviewPct: 0, reviewDays: [], finalReview: false, groupReview: null, practiceNote: null,
};
const LIST = "Chương 1\n- Tập hợp\n- Quan hệ\n- Hàm\nChương 2\n- Đồ thị\n- Cây\n- Đường đi";

/** Rảnh 08:00–12:00 mọi ngày, một môn có hai chương, sáu bài, mỗi bài 60 phút. */
async function student(settings: Partial<StudyPlanSettings> = {}) {
  const [user] = await createProfiles(["An"]);
  await ok(user, "PATCH", "/availability", { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "08:00", localEnd: "12:00", kind: "available" })), limits: { dailyCapMin: 600, minSessionMin: 30, maxSessionMin: 120, breakMin: 0 } }, { version: 1 });
  const { id: subjectId } = await ok(user, "POST", "/subjects", { newSemester: { name: "HK1" }, name: "Toán", color: "courses" });
  const topics: TopicDTO[] = await ok(user, "POST", "/topics/paste", { subjectId, text: LIST });
  const lessons = topics.filter(({ parentId }) => parentId), idOf = (name: string) => topics.find((one) => one.name === name)!.id;
  const draft = {
    subjectId, examId: null as string | null, title: "Ôn Toán", startDate: day(1), endDate: day(14), lessonIds: lessons.map(({ id }) => id),
    minutes: lessons.map(({ id }) => ({ id, min: 60 as number | null })), settings: { ...SETTINGS, ...settings },
  };
  const look = (more = {}): Promise<PreviewDTO> => ok(user, "POST", "/study-plans/preview", { ...draft, ...more });
  const save = async (more = {}): Promise<string> => { const { now, hash } = await look(more); return (await ok(user, "POST", "/study-plans", { ...draft, ...more, now, hash })).id; };
  const read = (id: string): Promise<StudyPlanDTO> => ok(user, "GET", `/study-plans/${id}`);
  return { user, subjectId, idOf, draft, look, save, read };
}
/** Như thể đã `days` ngày trôi qua đối với các phiên này. */
const pass = async (sessions: SessionDTO[], days: number) => {
  for (const { id } of sessions) await admin`update app.time_blocks set start_at = start_at - make_interval(days => ${days}), end_at = end_at - make_interval(days => ${days}) where id = ${id}`;
};
const answer = (user: string, { id, version }: SessionDTO, body: object) => ok(user, "POST", `/time-blocks/${id}/outcome`, body, { version });
const times = (sessions: SessionDTO[]) => sessions.map(({ id, startAt, endAt, state }) => [id, startAt, endAt, state]);

describe("tạo kế hoạch", () => {
  it("xem trước không ghi gì; lưu đúng những gì đã thấy, và bấm hai lần chỉ ra một kế hoạch", async () => {
    const { user, draft, look, read, idOf } = await student({ practicePct: 40, reviewDays: [1], reviewPct: 10, finalReview: true, groupReview: { every: 1, minutes: 30 } });
    const seen = await look();
    expect(seen.result.missingMin).toBe(0);
    expect(await ok(user, "GET", "/study-plans")).toEqual([]);
    expect((await ok(user, "GET", "/tasks")).items).toEqual([]);

    const body = { ...draft, now: seen.now, hash: seen.hash }, key = randomUUID();
    const { id } = await measured(user, true, () => ok(user, "POST", "/study-plans", body, { key }));
    expect(await ok(user, "POST", "/study-plans", body, { key })).toEqual({ id });
    expect(await call(user, "POST", "/study-plans", body)).toMatchObject(invalidAt("lessonIds"));

    const plan = await read(id);
    expect(plan.sessions.map(({ startAt, endAt }) => [startAt, endAt])).toEqual(seen.result.sessions.map(({ from, to }) => [new Date(from * 60_000).toISOString(), new Date(to * 60_000).toISOString()]));
    expect(plan.items.map(({ title, kind }) => `${kind} ${title}`)).toEqual([
      "lesson Tập hợp", "lesson Quan hệ", "lesson Hàm", "lesson Đồ thị", "lesson Cây", "lesson Đường đi", "group Ôn Chương 1", "group Ôn Chương 2", "final Ôn tổng"]);
    expect(plan.items[0]).toMatchObject({ topicId: idOf("Tập hợp"), chapterName: "Chương 1", doneMin: 0, behindMin: 0, learned: false });
    expect(plan.attention).toEqual({ behindMin: 0, missed: 0, fits: true, suggest: false });
    expect(await ok(user, "GET", "/study-plans")).toMatchObject([{ id, lessons: 6, learned: 0, behindMin: 0, missed: 0, nextAt: plan.sessions[0]!.startAt }]);
    const titles = (await ok(user, "GET", `/calendar?from=${day(1)}&to=${day(14)}&kinds=block`)).map(({ title }: { title: string }) => title);
    expect(titles).toEqual(expect.arrayContaining(["Tập hợp", "Luyện tập: Tập hợp", "Ôn: Tập hợp", "Ôn Chương 1", "Ôn tổng"]));
  });

  it("lịch đổi sau khi xem trước thì không lưu gì", async () => {
    const { user, draft, look } = await student();
    const { now, hash } = await look();
    await ok(user, "PATCH", "/availability", { rules: [{ weekday: 1, localStart: "13:00", localEnd: "20:00", kind: "available" }] }, { version: 2 });
    expect(await call(user, "POST", "/study-plans", { ...draft, now, hash })).toMatchObject(CHANGED);
    expect(await call(user, "POST", "/study-plans", { ...draft, now: new Date(Date.now() - 3 * 3_600_000).toISOString(), hash })).toMatchObject(CHANGED);
    expect(await call(user, "POST", "/study-plans", { ...draft, now: new Date(Date.now() + 60_000).toISOString(), hash })).toMatchObject(CHANGED);
    expect((await ok(user, "GET", "/tasks")).items).toEqual([]);
  });

  it("thiếu chỗ thì nói rõ thiếu bao nhiêu phút và có cách xử lý, không nhồi", async () => {
    const { user, look } = await student();
    const { result, options, forecast } = await look({ endDate: day(2) });
    expect(result.missingMin).toBe(120);
    expect(result.weeks.reduce((sum, { missingMin }) => sum + missingMin, 0)).toBe(120);
    expect(options.length).toBeGreaterThan(0);
    // Lịch sau ngày kết thúc cũng được tính: bận hết ngày thứ ba thì dự kiến lùi một ngày.
    expect(forecast).toMatchObject({ date: day(3), endDate: day(3), needMin: 360 });
    expect(options).toContainEqual({ kind: "more_days", addDays: 1, endDate: day(3) });
    await ok(user, "POST", "/events", { kind: "class", title: "Bận", start: { date: day(3), time: "07:00" }, end: { date: day(3), time: "13:00" } });
    expect((await look({ endDate: day(2) })).forecast).toMatchObject({ date: day(4), endDate: day(4) });
    expect((await look()).forecast).toBeNull();
  });

  it("từ chối ngày đã qua, bài đã có kế hoạch, kỳ thi của môn khác và ngày kết thúc sau ngày thi", async () => {
    const { user, draft, subjectId, save } = await student();
    const send = (more: object) => call(user, "POST", "/study-plans/preview", { ...draft, ...more });
    expect(await send({ startDate: day(-1) })).toMatchObject(invalidAt("startDate"));
    expect(await send({ endDate: day(0) })).toMatchObject(invalidAt("endDate"));
    expect(await send({ lessonIds: [randomUUID()] })).toMatchObject(invalidAt("lessonIds"));
    const other = await ok(user, "POST", "/subjects", { newSemester: { name: "HK2" }, name: "Lý", color: "tasks" });
    const exam = (id: string) => ok(user, "POST", "/exams", { title: "Cuối kỳ", subjectId: id, start: { date: day(10), time: "09:00" }, durationMin: 60 });
    expect(await send({ examId: (await exam(other.id)).id })).toMatchObject(invalidAt("examId"));
    const { id: examId } = await exam(subjectId);
    expect(await send({ examId })).toMatchObject(invalidAt("endDate"));
    await save({ examId, endDate: day(10) });
    expect(await send({})).toMatchObject(invalidAt("lessonIds"));
  });
});

describe("theo dõi", () => {
  it("chỉ câu trả lời mới tính là đã học; trả lời đủ thì bài xong và phiên ôn vẫn ở lại", async () => {
    const { user, save, read } = await student({ reviewDays: [3], reviewPct: 20 });
    const id = await save(), first = (await read(id)).sessions.filter(({ kind }) => kind === "learn")[0]!;
    const mine = (await read(id)).sessions.filter(({ taskId }) => taskId === first.taskId), learn = mine.filter(({ kind }) => kind === "learn"), review = mine.filter(({ kind }) => kind === "review");
    expect(review.length).toBeGreaterThan(0);
    expect(await call(user, "POST", `/time-blocks/${first.id}/outcome`, { outcome: "done" }, { version: 1 })).toMatchObject(invalidAt("outcome"));

    await pass(learn, 2);
    const item = async () => (await read(id)).items.find(({ taskId }) => taskId === first.taskId)!;
    expect(await item()).toMatchObject({ learned: false, doneMin: 0 });
    expect(await call(user, "POST", `/time-blocks/${first.id}/outcome`, { outcome: "done" }, { version: 9 })).toMatchObject(CONFLICT);
    for (const one of learn) await answer(user, one, { outcome: "done" });
    expect(await item()).toMatchObject({ learned: true, status: "completed", behindMin: 0, nextReviewAt: review[0]!.startAt });
    const listed = await ok(user, "GET", `/calendar?from=${day(0)}&to=${day(14)}&kinds=block`);
    expect(listed.find(({ sourceId }: { sourceId: string }) => sourceId === review[0]!.id)).toMatchObject({ completed: false, studyKind: "review" });

    // Hỏi lại được, và phần nhớ lại đi cùng phiên ôn.
    await pass(review, 10);
    await answer(user, review[0]!, { outcome: "done", recallNote: "Ba tính chất", recallRating: "partial" });
    expect((await read(id)).sessions.find((one) => one.id === review[0]!.id)).toMatchObject({ state: "done", recallNote: "Ba tính chất", recallRating: "partial" });
    await withActor(user, (tx) => setMastered(tx, id, first.taskId, true));
    expect(await item()).toMatchObject({ mastered: true });
  });

  it("đồng hồ máy chủ bị chỉnh lùi vài giây giữa lúc xem và lúc lưu thì vẫn lưu được", async () => {
    const { user, draft, look } = await student(), now = new Date(Date.now() + 4_000).toISOString(), { hash } = await look();
    await ok(user, "POST", "/study-plans", { ...draft, now, hash });
  });
  it("phiên vừa hết thì được hỏi; quá 24 giờ thì tính là chưa học mà vẫn trả lời được", async () => {
    const { user, save, read } = await student();
    const id = await save(), [first, second] = (await read(id)).sessions as [SessionDTO, SessionDTO];
    await admin`update app.time_blocks set start_at = now() - interval '2 hours', end_at = now() - interval '1 hour' where id = ${first.id}`;
    await admin`update app.time_blocks set start_at = now() - interval '27 hours', end_at = now() - interval '26 hours' where id = ${second.id}`;
    expect((await ok(user, "GET", "/study-plans/pending")).sessions).toMatchObject([{ id: first.id, planId: id, kind: "learn" }]);
    const states = (await read(id)).sessions.filter((one) => [first.id, second.id].includes(one.id)).map(({ state, answered }) => [state, answered]);
    expect(states).toEqual([["missed", false], ["waiting", false]]);
    await answer(user, second, { outcome: "partial", missingMin: 20 });
    expect((await read(id)).items.find(({ taskId }) => taskId === second.taskId)).toMatchObject({ doneMin: 40, behindMin: 20, learned: false });
  });
});

describe("xếp lại", () => {
  it("học hai bài, lỡ hai bài: đề xuất, áp dụng một phần, hoàn tác; phần đã học không đổi", async () => {
    const { user, save, read } = await student();
    const id = await save(), before = (await read(id)).sessions, past = before.slice(0, 4);
    await pass(past, 3);
    for (const one of past.slice(0, 2)) await answer(user, one, { outcome: "done" });
    for (const one of past.slice(2)) await answer(user, one, { outcome: "missed" });
    const behind = await read(id);
    expect(behind.attention).toEqual({ behindMin: 120, missed: 2, fits: true, suggest: true });
    expect(behind.items.filter(({ learned }) => learned)).toHaveLength(2);
    expect((await ok(user, "GET", "/study-plans/pending")).plans).toMatchObject([{ id, missed: 2 }]);

    const proposed = async (): Promise<PlanDTO> => ok(user, "GET", `/schedule-plans/${(await ok(user, "POST", "/schedule-plans", { trigger: "rebalance_study", studyPlanId: id })).id}`);
    const first = await proposed(), changes = first.groups.flatMap((group) => group.changes);
    expect(first.state).toBe("proposed");
    expect(changes.filter(({ kind }) => kind === "create")).toHaveLength(2);
    expect(first.groups.length).toBeGreaterThan(1);
    await measured(user, true, () => ok(user, "POST", `/schedule-plans/${first.id}/apply`, { groupIds: [first.groups[0]!.id] }));
    const applied = await read(id), learned = (sessions: SessionDTO[]) => times(sessions.filter(({ id: one }) => past.some((block) => block.id === one)));
    expect(learned(applied.sessions)).toEqual(learned(behind.sessions));
    expect(applied.sessions.filter(({ id: one }) => !before.some((block) => block.id === one)).every(({ kind }) => kind === "learn")).toBe(true);
    expect(applied.attention.behindMin).toBe(60);

    await ok(user, "POST", `/schedule-plans/${first.id}/undo`);
    const undone = await read(id);
    expect(times(undone.sessions)).toEqual(times(behind.sessions));
    expect(undone.items).toMatchObject(behind.items.map(({ taskId, status }) => ({ taskId, status })));

    const again = await proposed();
    await ok(user, "POST", `/schedule-plans/${again.id}/apply`, {});
    const done = await read(id);
    expect(done.attention).toEqual({ behindMin: 0, missed: 0, fits: true, suggest: false });
    expect(learned(done.sessions)).toEqual(learned(behind.sessions));
  });

  it("phiên khóa đứng yên; kế hoạch đủ chỗ thì không có gì để đổi; lịch đổi thì đề xuất thành cũ", async () => {
    const { user, save, read } = await student();
    const id = await save(), create = async (): Promise<PlanDTO> => ok(user, "GET", `/schedule-plans/${(await ok(user, "POST", "/schedule-plans", { trigger: "rebalance_study", studyPlanId: id })).id}`);
    expect((await create()).groups).toEqual([]);
    const sessions = (await read(id)).sessions, last = sessions.at(-1)!;
    await ok(user, "PATCH", `/time-blocks/${last.id}`, { locked: true }, { version: last.version });
    await pass(sessions.slice(0, 1), 3);
    await answer(user, sessions[0]!, { outcome: "missed" });
    const made = await create();
    expect(made.groups.flatMap((group) => group.changes).some(({ blockId }) => blockId === last.id)).toBe(false);
    await answer(user, { ...sessions[0]!, version: 2 }, { outcome: "done" });
    expect(await call(user, "POST", `/schedule-plans/${made.id}/apply`, {})).toMatchObject(failure(409, "STALE_PLAN"));
  });

  it("hai bộ xếp lịch không bao giờ dời cùng một phiên", async () => {
    const { user, save, read } = await student();
    const id = await save(), before = times((await read(id)).sessions), { taskId } = (await read(id)).items[0]!;
    await ok(user, "POST", "/tasks", { title: "Bài tập lớn", estimatedMin: 240, due: { date: day(5), time: "12:00" }, priority: "high" });
    const { id: planId } = await ok(user, "POST", "/schedule-plans", { trigger: "optimize_range", from: day(0), to: day(6) });
    const made: PlanDTO = await ok(user, "GET", `/schedule-plans/${planId}`);
    expect(made.groups.length).toBeGreaterThan(0);
    await ok(user, "POST", `/schedule-plans/${planId}/apply`, {});
    expect(times((await read(id)).sessions)).toEqual(before);
    expect(await call(user, "POST", "/schedule-plans", { trigger: "prioritize_task", taskId, target: "asap" })).toMatchObject(invalidAt("taskId"));
  });
});

describe("sửa, dừng, mẫu", () => {
  it("dừng thì phiên tới rời lịch, task của bài và phần đã học còn lại; xóa môn cũng dừng", async () => {
    const { user, save, read, subjectId } = await student({ finalReview: true, reviewPct: 10 });
    const id = await save(), sessions = (await read(id)).sessions;
    await pass(sessions.slice(0, 1), 2);
    await answer(user, sessions[0]!, { outcome: "done" });
    expect(await call(user, "PATCH", `/study-plans/${id}`, { endDate: day(-1) }, { version: 1 })).toMatchObject(invalidAt("endDate"));
    await measured(user, false, () => ok(user, "PATCH", `/study-plans/${id}`, { title: "Tên mới" }, { version: 1 }));
    await measured(user, true, () => ok(user, "DELETE", `/study-plans/${id}`, undefined, { version: 2 }));
    expect(await read(id)).toMatchObject({ state: "archived", title: "Tên mới", sessions: [{ id: sessions[0]!.id, state: "done" }] });
    expect((await read(id)).items.map(({ kind }) => kind)).toEqual(Array(6).fill("lesson"));
    expect(await ok(user, "GET", "/study-plans")).toEqual([]);

    const again = await save({ title: "Lần hai" });
    const { version } = await ok(user, "GET", `/subjects/${subjectId}`);
    await measured(user, true, () => ok(user, "DELETE", `/subjects/${subjectId}`, undefined, { version }));
    expect(await call(user, "GET", `/study-plans/${again}`)).toMatchObject(NOT_FOUND);
    const upcoming = await admin`select 1 from app.time_blocks where study_plan_id = ${again} and deleted_at is null and start_at > now()`;
    expect(upcoming).toHaveLength(0);
  });

  it("lưu, liệt kê và xóa mẫu của mình", async () => {
    const { user } = await student();
    const saved = await measured(user, false, () => ok(user, "POST", "/study-templates", { name: "Của tôi", settings: SETTINGS }));
    expect(await ok(user, "GET", "/study-templates")).toEqual([{ id: saved.id, name: "Của tôi", settings: SETTINGS, version: 1 }]);
    await ok(user, "DELETE", `/study-templates/${saved.id}`, undefined, { version: 1 });
    expect(await ok(user, "GET", "/study-templates")).toEqual([]);
  });
});
