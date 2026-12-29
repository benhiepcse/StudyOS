import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as calendarRoute from "@/app/api/v1/calendar/route";
import * as dayRoute from "@/app/api/v1/calendar/day/route";
import * as unscheduledRoute from "@/app/api/v1/calendar/unscheduled/route";
import * as dashboardRoute from "@/app/api/v1/dashboard/route";
import * as hubEventRoute from "@/app/api/v1/hub-events/[id]/route";
import * as moveRoute from "@/app/api/v1/hub-tasks/[id]/move/route";
import * as partRoute from "@/app/api/v1/hub-tasks/[id]/part/route";
import * as taskRoute from "@/app/api/v1/hub-tasks/[id]/route";
import * as hubCalendarRoute from "@/app/api/v1/hubs/[id]/calendar/route";
import * as hubEventsRoute from "@/app/api/v1/hubs/[id]/events/route";
import * as tasksRoute from "@/app/api/v1/hubs/[id]/tasks/route";
import * as blockRoute from "@/app/api/v1/time-blocks/[id]/route";
import * as blocksRoute from "@/app/api/v1/time-blocks/route";
import { JOBS } from "@/jobs";
import { createSubject } from "@/modules/academic/service";
import type { BlockDTO, CalendarItem, UnscheduledDTO } from "@/modules/calendar/domain";
import { createBlock } from "@/modules/calendar/service";
import { createExam } from "@/modules/exams/service";
import { createGoal, getGoal } from "@/modules/goals/service";
import type { HubCalendarDTO, HubEventDTO, HubTaskDTO } from "@/modules/hub-tasks/domain";
import { createMilestone } from "@/modules/hub-tasks/milestones";
import { createSprint, getWork, restoreHubTask } from "@/modules/hub-tasks/service";
import { getOverview } from "@/modules/hub-tasks/overview";
import { createHub, createInvite, joinHub, leaveHub, listActivity, restoreLeftHub, withCode } from "@/modules/hubs/service";
import { activityText } from "@/modules/hubs/text";
import { castBallot, openVote } from "@/modules/hubs/vote-service";
import { listNotifications } from "@/modules/notifications/service";
import { createTask, transitionTask } from "@/modules/tasks/service";
import { withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/calendar": calendarRoute, "/calendar/unscheduled": unscheduledRoute, "/calendar/day": dayRoute, "/dashboard": dashboardRoute,
  "/time-blocks": blocksRoute, "/time-blocks/:id": blockRoute,
  "/hubs/:id/calendar": hubCalendarRoute, "/hubs/:id/events": hubEventsRoute, "/hub-events/:id": hubEventRoute,
  "/hubs/:id/tasks": tasksRoute, "/hub-tasks/:id": taskRoute, "/hub-tasks/:id/move": moveRoute, "/hub-tasks/:id/part": partRoute,
});

let [a, b, c, d]: string[] = [];
beforeAll(async () => {
  [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
});
const hubs: string[] = [];
afterAll(async () => {
  await admin`delete from app.jobs where payload ->> 'hubId' = any(${hubs}::text[])`;
  await cleanup();
});

type Id = { id: string };
type Versioned = Id & { version: number };
async function hubOf(first: string, ...others: string[]): Promise<string> {
  const { id } = await withActor(first, (tx) => createHub(tx, { name: "Nhóm", color: "hub" }));
  hubs.push(id);
  await admin`insert into app.hub_members (hub_id, user_id) select ${id}, unnest(${others}::uuid[])`;
  return id;
}
const people = (...users: string[]) => users.map((userId) => ({ userId }));
const at = (text: string) => ({ date: text.slice(0, 10), time: text.slice(11) });
const span = (start: string, end: string) => ({ start: at(start), end: at(end) });
/** Ngày 09/01/2030. Mỗi test có người mới khi phiên có thể vướng nhau. */
const on9 = (start: string, end: string) => span(`2030-01-09 ${start}`, `2030-01-09 ${end}`);
const DAY9 = "from=2030-01-09&to=2030-01-09";
const newTask = (user: string, hub: string, fields: object = {}): Promise<HubTaskDTO> => ok(user, "POST", `/hubs/${hub}/tasks`, { title: "ERD", ...fields });
const edit = (user: string, task: Versioned, body: object): Promise<HubTaskDTO> => ok(user, "PATCH", `/hub-tasks/${task.id}`, body, { version: task.version });
const version = async (table: string, { id }: Id) => Number((await admin`select version from app.${admin(table)} where id = ${id}`)[0].version);
const assign = async (user: string, task: Id, ...users: string[]) => edit(user, { ...task, version: await version("hub_tasks", task) }, { assignees: people(...users) });
const part = (user: string, task: Id, done: boolean): Promise<HubTaskDTO> => ok(user, "PUT", `/hub-tasks/${task.id}/part`, { done });
const move = (user: string, task: Id, status: string): Promise<HubTaskDTO> => ok(user, "POST", `/hub-tasks/${task.id}/move`, { status });
const trash = async (user: string, task: Id) => ok(user, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: await version("hub_tasks", task) });
const addBlock = (user: string, task: Id, time: object = on9("08:00", "09:00")) => call(user, "POST", "/time-blocks", { hubTaskId: task.id, ...time });
const newBlock = async (user: string, task: Id, time: object = on9("08:00", "09:00")): Promise<BlockDTO> =>
  ok(user, "POST", "/time-blocks", { hubTaskId: task.id, ...time });
const blocks = (user: string, query = DAY9): Promise<BlockDTO[]> => ok(user, "GET", `/time-blocks?${query}`);
const getBlock = (user: string, { id }: Id): Promise<BlockDTO> => ok(user, "GET", `/time-blocks/${id}`);
const rowOf = async ({ id }: Id) => {
  const [row] = await admin`select placement, deleted_at is not null as deleted, version::int as version from app.time_blocks where id = ${id}`;
  return row as unknown as { placement: string; deleted: boolean; version: number };
};
const PAST = "from=2020-01-09&to=2020-01-09";
/** Phiên đã qua: 08:00–09:00 ngày 09/01/2020. */
async function pastBlock(user: string, task: Id): Promise<BlockDTO> {
  return newBlock(user, task, span("2020-01-09 08:00", "2020-01-09 09:00"));
}
const calendar = (user: string, query = DAY9): Promise<CalendarItem[]> => ok(user, "GET", `/calendar?${query}`);
const hubCalendar = (user: string, hub: string, query = DAY9): Promise<HubCalendarDTO> => ok(user, "GET", `/hubs/${hub}/calendar?${query}`);
const meet = (user: string, hub: string, fields: object = {}): Promise<HubEventDTO> =>
  ok(user, "POST", `/hubs/${hub}/events`, { title: "Họp", ...on9("08:30", "09:30"), ...fields });
const unscheduled = (user: string): Promise<UnscheduledDTO> => ok(user, "GET", "/calendar/unscheduled");
const leave = (user: string, hub: string) => withActor(user, (tx) => leaveHub(tx, hub));

/** sync_rev và plan_rev của từng người tăng bao nhiêu, dạng "1/0". */
async function bumps(users: string[], run: () => Promise<unknown>): Promise<string[]> {
  const read = async () => new Map((await admin`
    select user_id, sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = any(${users}::uuid[])`)
    .map((row) => [row.user_id, row]));
  const before = await read();
  await run();
  const after = await read();
  return users.map((user) => `${after.get(user)!.sync - before.get(user)!.sync}/${after.get(user)!.plan - before.get(user)!.plan}`);
}

describe("ngày dự kiến", () => {
  it("đặt lúc tạo, sửa và bỏ được; mọi thành viên đều sửa được; có trong nhật ký", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { planned: on9("08:00", "17:00"), assignees: people(a) });
    expect(task).toMatchObject({ plannedStartAt: "2030-01-09T01:00:00.000Z", plannedEndAt: "2030-01-09T10:00:00.000Z", dueAt: null });
    const moved = await edit(b, task, { planned: span("2030-01-10 08:00", "2030-01-12 08:00") });
    expect(moved).toMatchObject({ plannedStartAt: "2030-01-10T01:00:00.000Z", plannedEndAt: "2030-01-12T01:00:00.000Z", version: 2 });
    const { items: [line] } = await withActor(a, (tx) => listActivity(tx, hub));
    const { text, changes } = activityText(line, a);
    expect(text).toBe("Bình đã sửa task “ERD”.");
    expect(changes).toHaveLength(2);
    expect(changes).toEqual(expect.arrayContaining([
      { label: "Dự kiến bắt đầu", from: "08:00 09/01/2030", to: "08:00 10/01/2030" },
      { label: "Dự kiến kết thúc", from: "17:00 09/01/2030", to: "08:00 12/01/2030" }]));
    // Sửa trường khác không đụng tới ngày dự kiến.
    expect(await edit(a, moved, { title: "ERD 2" })).toMatchObject({ plannedStartAt: moved.plannedStartAt });
    expect(await edit(a, { ...moved, version: 3 }, { planned: null })).toMatchObject({ plannedStartAt: null, plannedEndAt: null });
  });

  it("từ chối khoảng ngược, dài hơn 31 ngày, hoặc thiếu một đầu; database cũng giữ luật đó", async () => {
    const hub = await hubOf(a);
    const send = (planned: unknown) => call(a, "POST", `/hubs/${hub}/tasks`, { title: "x", planned });
    expect(await send(on9("09:00", "09:00"))).toMatchObject(invalidAt("planned.end"));
    expect(await send(span("2030-01-01 08:00", "2030-02-01 08:01"))).toMatchObject(invalidAt("planned.end"));
    expect((await send(span("2030-01-01 08:00", "2030-02-01 08:00"))).status).toBe(200);
    expect((await send({ start: at("2030-01-01 08:00") })).status).toBe(422);
    await expect(admin`update app.hub_tasks set planned_end_at = null where hub_id = ${hub}`).rejects.toMatchObject({ code: "23514" });
  });

  it("31 ngày là 31 ngày trên lịch, dù đổi giờ mùa làm nó dài hay ngắn đi một giờ", async () => {
    const [berliner] = await createProfiles(["Berlin"]);
    await admin`update app.profiles set timezone = 'Europe/Berlin' where id = ${berliner}`;
    const hub = await hubOf(berliner);
    const send = (start: string, end: string) => call(berliner, "POST", `/hubs/${hub}/tasks`, { title: "x", planned: span(start, end) });
    expect((await send("2030-10-01 00:00", "2030-11-01 00:00")).status).toBe(200); // 745 giờ
    expect(await send("2030-10-01 00:00", "2030-11-01 00:01")).toMatchObject(invalidAt("planned.end"));
    expect((await send("2030-03-15 00:00", "2030-04-15 00:00")).status).toBe(200); // 743 giờ
    expect(await send("2030-03-15 00:00", "2030-04-15 00:01")).toMatchObject(invalidAt("planned.end")); // chưa tới 744 giờ
    // Nơi đổi hẳn 2 giờ: từ chối bằng một câu, chứ không vỡ ở ràng buộc của database.
    await admin`update app.profiles set timezone = 'Antarctica/Troll' where id = ${berliner}`;
    expect(await send("2030-10-01 00:00", "2030-11-01 00:00")).toMatchObject(invalidAt("planned.end"));
  });
});

describe("lịch họp", () => {
  it("mọi thành viên thêm, sửa, xóa được; người khác được báo; nhật ký không chứa địa chỉ link", async () => {
    const hub = await hubOf(a, b, c);
    const link = "https://meet.google.com/abc";
    const meeting = await meet(b, hub, { title: " Họp nhóm ", location: "P. 201", link });
    expect(meeting).toEqual({
      id: expect.any(String), hubId: hub, title: "Họp nhóm", startAt: "2030-01-09T01:30:00.000Z", endAt: "2030-01-09T02:30:00.000Z",
      location: "P. 201", link, createdBy: b, version: 1,
    });
    for (const user of [a, b, c]) expect(await ok(user, "GET", `/hub-events/${meeting.id}`)).toEqual(meeting);
    const moved: HubEventDTO = await ok(c, "PATCH", `/hub-events/${meeting.id}`, { end: at("2030-01-09 10:00"), link: "" }, { version: 1 });
    expect(moved).toEqual({ ...meeting, endAt: "2030-01-09T03:00:00.000Z", link: null, version: 2 });
    // Không đổi gì: không tăng phiên bản, không nhật ký, không báo ai.
    expect(await bumps([a, b, c], () => ok(c, "PATCH", `/hub-events/${meeting.id}`, { title: "Họp nhóm" }, { version: 2 }))).toEqual(["0/0", "0/0", "0/0"]);
    expect(await call(a, "PATCH", `/hub-events/${meeting.id}`, { title: "x" }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await call(a, "DELETE", `/hub-events/${meeting.id}`, undefined, { version: 1 })).toMatchObject(CONFLICT);
    await ok(a, "DELETE", `/hub-events/${meeting.id}`, undefined, { version: 2 });
    expect(await call(a, "GET", `/hub-events/${meeting.id}`)).toMatchObject(NOT_FOUND);

    const notices = async (user: string) => (await admin`
      select kind, data from app.notifications where user_id = ${user} and hub_id = ${hub} order by created_at`).map(({ kind }) => kind);
    expect(await notices(a)).toEqual(["meeting_created", "meeting_edited"]);
    expect(await notices(b)).toEqual(["meeting_edited", "meeting_deleted"]);
    expect(await notices(c)).toEqual(["meeting_created", "meeting_deleted"]);
    const { items } = await withActor(a, (tx) => listActivity(tx, hub));
    expect(items.slice(0, 3).map((item) => activityText(item, a).text)).toEqual([
      "Bạn đã xóa lịch họp “Họp nhóm”.", "Chi đã sửa lịch họp “Họp nhóm”.", "Bình đã thêm lịch họp “Họp nhóm”."]);
    expect(activityText(items[1], a).changes).toEqual(expect.arrayContaining([
      { label: "Kết thúc", from: "09:30 09/01/2030", to: "10:00 09/01/2030" }, { label: "Link", from: "Có", to: "Không có" }]));
    const [{ text }] = await admin`select string_agg(diff::text, '') || (select string_agg(data::text, '') from app.notifications where hub_id = ${hub}) as text
      from app.activity_logs where hub_id = ${hub}`;
    expect(text).not.toContain("meet.google.com");
  });

  it("từ chối giờ sai, dài hơn 24 giờ, link không phải http, trường lạ", async () => {
    const hub = await hubOf(a);
    const send = (fields: object) => call(a, "POST", `/hubs/${hub}/events`, { title: "x", ...on9("08:00", "09:00"), ...fields });
    expect(await send(on9("09:00", "09:00"))).toMatchObject(invalidAt("end"));
    expect(await send(span("2030-01-09 08:00", "2030-01-10 08:01"))).toMatchObject(invalidAt("end"));
    for (const link of ["javascript:alert(1)", "data:text/html,x", "meet"]) expect(await send({ link })).toMatchObject(invalidAt("link"));
    expect(await send({ title: "x".repeat(121) })).toMatchObject(invalidAt("title"));
    expect((await send({ hubId: hub })).status).toBe(422);
    const meeting = await meet(a, hub);
    expect(await call(a, "PATCH", `/hub-events/${meeting.id}`, { end: at("2030-01-09 08:00") }, { version: 1 })).toMatchObject(invalidAt("end"));
    expect((await call(a, "PATCH", `/hub-events/${meeting.id}`, {}, { version: 1 })).status).toBe(422);
    await admin`insert into app.hub_events (hub_id, title, start_at, end_at)
      select ${hub}, 'x', '2031-01-01', '2031-01-02' from generate_series(1, 499)`;
    expect(await send({})).toMatchObject(failure(409, "LIST_LIMIT"));
  });

  it("người ngoài và người đã rời nhận cùng một 404 như mã lạ, và 0 dòng bằng SQL; app_runtime không ghi thẳng được", async () => {
    const hub = await hubOf(a, b);
    const meeting = await meet(b, hub);
    await leave(b, hub);
    const none = "00000000-0000-4000-8000-000000000000";
    for (const user of [b, d]) {
      const tries = (event: string, home: string) => [
        call(user, "GET", `/hub-events/${event}`), call(user, "PATCH", `/hub-events/${event}`, { title: "y" }, { version: 1 }),
        call(user, "DELETE", `/hub-events/${event}`, undefined, { version: 1 }), call(user, "POST", `/hubs/${home}/events`, { title: "y", ...on9("08:00", "09:00") }),
        call(user, "GET", `/hubs/${home}/calendar?${DAY9}`),
      ];
      const [real, fake] = [await Promise.all(tries(meeting.id, hub)), await Promise.all(tries(none, none))];
      expect(real).toEqual(fake);
      for (const answer of real) expect(answer).toMatchObject(NOT_FOUND);
      expect(await withActor(user, (tx) => tx`select 1 from app.hub_events where hub_id = ${hub}`)).toHaveLength(0);
      expect(await calendar(user)).toEqual([]);
    }
    for (const write of [
      () => withActor(a, (tx) => tx`update app.hub_events set title = 'y' where id = ${meeting.id}`),
      () => withActor(a, (tx) => tx`insert into app.hub_events (hub_id, title, start_at, end_at) values (${hub}, 'y', now(), now() + interval '1 hour')`),
      () => withActor(a, (tx) => tx`delete from app.hub_events`),
    ]) await expect(write()).rejects.toMatchObject({ code: "42501" });
  });
});

describe("GET /hubs/{id}/calendar", () => {
  it("việc dự kiến, deadline, Sprint, mốc và lịch họp chạm vào khoảng; giống hệt nhau với mọi thành viên", async () => {
    const hub = await hubOf(a, b);
    const inside = await newTask(a, hub, { title: "dự kiến", planned: span("2030-01-08 08:00", "2030-01-10 08:00"), due: { date: "2030-03-01" } });
    const due = await newTask(a, hub, { title: "hạn", due: { date: "2030-01-09" } });
    await newTask(a, hub, { title: "ngoài", planned: span("2030-01-08 08:00", "2030-01-09 00:00"), due: { date: "2030-01-10", time: "00:00" } });
    await newTask(a, hub, { title: "không ngày" });
    await trash(a, await newTask(a, hub, { title: "đã xóa", due: { date: "2030-01-09" } }));
    const [sprint, milestone] = await withActor(a, async (tx) => {
      const made = [await createSprint(tx, hub, { name: "S1", startOn: "2030-01-01", endOn: "2030-01-09" }),
        await createMilestone(tx, hub, { title: "Demo", dueOn: "2030-01-09" })] as const;
      await createSprint(tx, hub, { name: "S2", startOn: "2030-01-10", endOn: "2030-01-20" });
      await createMilestone(tx, hub, { title: "Nộp", dueOn: "2030-01-10" });
      return made;
    });
    const [meeting, night] = [await meet(b, hub), await meet(b, hub, span("2030-01-08 23:00", "2030-01-09 01:00"))];
    await meet(b, hub, span("2030-01-08 23:00", "2030-01-09 00:00"));
    const seen = await hubCalendar(a, hub);
    expect(seen).toEqual({ tasks: [inside, due], sprints: [sprint], milestones: [milestone], meetings: [night, meeting] });
    expect(await hubCalendar(b, hub)).toEqual(seen);
    expect((await call(a, "GET", `/hubs/${hub}/calendar?from=2030-01-01&to=2030-04-01`)).status).toBe(422);
    expect((await call(a, "GET", `/hubs/${hub}/calendar`)).status).toBe(422);
  });
});

describe("task nhóm trong lịch riêng", () => {
  it("hạn của task giao cho mình, lịch họp và phiên có tên và màu của Hub; người khác không thấy phiên", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const task = await newTask(mate, hub, { due: { date: "2030-01-09" }, assignees: people(me) });
    await newTask(mate, hub, { title: "của bạn", due: { date: "2030-01-09" }, assignees: people(mate) });
    await newTask(mate, hub, { title: "chưa ai", due: { date: "2030-01-09" } });
    const meeting = await meet(mate, hub, { location: "P. 201" });
    const block = await measured(me, true, () => newBlock(me, task));
    const ref = { id: hub, name: "Nhóm", color: "hub" };
    expect(block).toEqual({
      id: expect.any(String), taskId: null, hubTaskId: task.id, hub: ref, taskTitle: "ERD", startAt: "2030-01-09T01:00:00.000Z",
      endAt: "2030-01-09T02:00:00.000Z", locked: false, displaced: false, conflict: "OVERLAP", studyPlanId: null, studyKind: null, version: 1,
    });
    expect(await getBlock(me, block)).toEqual(block);
    expect(await blocks(me)).toEqual([block]);
    const none = { subjectId: null, color: "hub", location: null, locked: false, moved: false, conflict: null, completed: false, taskId: null,
      hubTaskId: null, hub: ref, originalDate: null, timezone: null, studyPlanId: null, studyKind: null };
    const mine = await calendar(me);
    expect(mine).toEqual([
      { ...none, key: `block:${block.id}`, kind: "block", source: "block", sourceId: block.id, version: 1, title: "ERD",
        startAt: block.startAt, endAt: block.endAt, conflict: "OVERLAP", hubTaskId: task.id },
      { ...none, key: `hub-event:${meeting.id}`, kind: "event", source: "hub_event", sourceId: meeting.id, version: 1, title: "Họp",
        startAt: meeting.startAt, endAt: meeting.endAt, location: "P. 201", locked: true },
      { ...none, key: `hub-task:${task.id}:due`, kind: "deadline", source: "hub_task", sourceId: task.id, version: 1, title: "ERD",
        startAt: task.dueAt, endAt: null, locked: true, hubTaskId: task.id },
    ]);
    expect((await calendar(mate)).map(({ title }) => title)).toEqual(["Họp", "của bạn"]);
    expect(await call(mate, "GET", `/time-blocks/${block.id}`)).toMatchObject(NOT_FOUND);
    expect((await calendar(me, `${DAY9}&kinds=event`)).map(({ source }) => source)).toEqual(["hub_event"]);
    expect(await calendar(me, `${DAY9}&subjectIds=${hub}`)).toEqual([]);
  });

  it("phiên muộn hơn hạn của task nhóm thì báo; nhóm đổi hạn thì báo theo; kéo phiên không đổi hạn hay phiên bản task", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const task = await newTask(mate, hub, { due: { date: "2030-01-08" }, assignees: people(me) });
    const block = await newBlock(me, task);
    expect(block.conflict).toBe("DEADLINE_MOVED");
    await edit(mate, task, { due: { date: "2030-01-20" } });
    expect((await getBlock(me, block)).conflict).toBeNull();
    const moved: BlockDTO = await measured(me, true, () => ok(me, "PATCH", `/time-blocks/${block.id}`, on9("10:00", "11:30"), { version: 1 }));
    expect(moved).toMatchObject({ startAt: "2030-01-09T03:00:00.000Z", hubTaskId: task.id, version: 2 });
    expect(await version("hub_tasks", task)).toBe(2);
    expect(await call(me, "PATCH", `/time-blocks/${block.id}`, { locked: true }, { version: 1 })).toMatchObject(CONFLICT);
    await measured(me, true, () => ok(me, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 2 }));
    expect(await blocks(me)).toEqual([]);
  });

  it("phiên của task nhóm và của task cá nhân không chồng nhau được", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const task = await newTask(me, hub, { assignees: people(me) });
    const own = await withActor(me, (tx) => createTask(tx, { title: "Riêng" }));
    await newBlock(me, task);
    const OVERLAP = failure(409, "TIME_BLOCK_OVERLAP");
    expect(await call(me, "POST", "/time-blocks", { taskId: own.id, ...on9("08:30", "10:00") })).toMatchObject(OVERLAP);
    await ok(me, "POST", "/time-blocks", { taskId: own.id, ...on9("09:00", "10:00") });
    expect(await addBlock(me, task, on9("09:30", "10:30"))).toMatchObject(OVERLAP);
  });

  it("chỉ người đang được giao tạo được; không được giao, không thấy, không còn và mã lạ có cùng một câu trả lời", async () => {
    const hub = await hubOf(a, b);
    const [task, dead] = [await newTask(a, hub, { assignees: people(b) }), await newTask(a, hub, { assignees: people(a) })];
    await trash(a, dead);
    const answers = [await addBlock(a, task), await addBlock(d, task), await addBlock(a, dead), await addBlock(a, { id: "00000000-0000-4000-8000-000000000000" })];
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(answers[0]).toMatchObject(invalidAt("hubTaskId"));
    const own = await withActor(a, (tx) => createTask(tx, { title: "Riêng" }));
    for (const body of [{}, { taskId: own.id, hubTaskId: task.id }]) {
      expect(await call(b, "POST", "/time-blocks", { ...body, ...on9("08:00", "09:00") })).toMatchObject(invalidAt("taskId"));
    }
    expect(await addBlock(b, task, on9("09:00", "09:00"))).toMatchObject(invalidAt("end"));
    // Không có đường ghi thẳng, và ràng buộc "đúng một task" nằm trong database.
    await expect(withActor(b, (tx) => tx`
      insert into app.time_blocks (user_id, hub_id, hub_task_id, hub_task_title, start_at, end_at)
      values (${b}, ${hub}, ${task.id}, 'x', now(), now() + interval '1 hour')`)).rejects.toMatchObject({ code: "42501" });
    await expect(admin`insert into app.time_blocks (user_id, start_at, end_at) values (${b}, now(), now() + interval '1 hour')`).rejects.toMatchObject({ code: "23514" });
    await expect(admin`
      insert into app.time_blocks (user_id, task_id, hub_id, hub_task_id, hub_task_title, start_at, end_at)
      values (${a}, ${own.id}, ${hub}, ${task.id}, 'x', now(), now() + interval '1 hour')`).rejects.toMatchObject({ code: "23514" });
  });
});

describe("không còn là việc của mình", () => {
  /** Một người có phiên đã qua, phiên đang chạy và phiên tương lai của cùng một task; rồi `end` xảy ra. */
  async function ended(end: (it: { me: string; mate: string; other: string; hub: string; task: HubTaskDTO }) => Promise<unknown>) {
    const [me, mate, other] = await createProfiles(["Tôi", "Bạn", "Khác"]);
    const hub = await hubOf(mate, me, other);
    const task = await newTask(mate, hub, { due: { date: "2020-01-01" }, assignees: people(me, mate) });
    const [past, running, future] = [await pastBlock(me, task), await newBlock(me, task, on9("08:00", "09:00")), await newBlock(me, task, on9("10:00", "11:00"))];
    await admin`update app.time_blocks set start_at = now() - interval '5 minutes', end_at = now() + interval '1 hour' where id = ${running.id}`;
    const theirs = await newBlock(mate, task, on9("08:00", "09:00"));
    await end({ me, mate, other, hub, task });
    expect([await rowOf(past), await rowOf(running), await rowOf(future)]).toEqual([
      { placement: "placed", deleted: false, version: 1 }, { placement: "placed", deleted: false, version: 1 }, { placement: "placed", deleted: true, version: 2 }]);
    expect(await blocks(me)).toEqual([]);
    expect(await call(me, "GET", `/time-blocks/${future.id}`)).toMatchObject(NOT_FOUND);
    // Tên lúc đó; không còn đường vào Hub, và không còn hạn để bị trễ.
    expect(await blocks(me, PAST)).toEqual([{ ...past, hub: null, conflict: null }]);
    expect((await calendar(me, PAST)).map(({ title, completed, hub, color }) => ({ title, completed, hub, color })))
      .toEqual([{ title: "ERD", completed: true, hub: null, color: null }]);
    // Phiên cũ không dời thành phiên mới được, chỉ xóa được.
    expect(await call(me, "PATCH", `/time-blocks/${past.id}`, on9("08:00", "09:00"), { version: 1 })).toMatchObject(failure(409, "TASK_COMPLETED"));
    expect(await addBlock(me, task)).toMatchObject(invalidAt("hubTaskId"));
    return { me, mate, other, hub, task, past, running, future, theirs };
  }

  it("bị gỡ khỏi task: chỉ phiên của người đó mất; tên không đổi theo task nữa; được giao lại thì phiên cũ không tự quay về", async () => {
    const { me, mate, task, past, future, theirs } = await ended(({ mate, task }) => assign(mate, task, mate));
    expect((await rowOf(theirs)).deleted).toBe(false);
    await edit(mate, { ...task, version: await version("hub_tasks", task) }, { title: "Tên mới" });
    expect((await getBlock(me, past)).taskTitle).toBe("ERD");
    expect((await getBlock(mate, theirs)).taskTitle).toBe("Tên mới");
    await assign(mate, task, me, mate);
    expect((await rowOf(future)).deleted).toBe(true);
    expect(await getBlock(me, past)).toMatchObject({ taskTitle: "Tên mới", hub: { name: "Nhóm" } });
  });

  it("rời Hub", async () => {
    await ended(({ me, hub }) => leave(me, hub));
  });

  it("rời Hub khi phần của mình đã xong: việc vẫn đứng tên mình, nhưng phiên tương lai mất", async () => {
    const { theirs } = await ended(async ({ me, hub, task }) => {
      // Ẩn rồi mới rời, nên phiên bản tăng thêm một; đưa về 1 để dùng chung phép so.
      await part(me, task, true);
      await admin`update app.time_blocks set version = 1, placement = 'placed' where user_id = ${me} and placement = 'hidden'`;
      await leave(me, hub);
    });
    expect((await rowOf(theirs)).deleted).toBe(false);
  });

  it("xong phần mình rồi rời: phiên đã qua giữ tên lúc đó, dù sau này nhóm đổi tên task rồi Hub bị xóa hẳn, hay bị biểu quyết đưa ra", async () => {
    for (const how of ["purge", "vote"]) {
      const [me, mate, other] = await createProfiles(["Tôi", "Bạn", "Khác"]);
      const hub = await hubOf(mate, me, other);
      const task = await newTask(mate, hub, { assignees: people(me) });
      const past = await pastBlock(me, task);
      await part(me, task, true);
      const vote = how === "vote" ? await withActor(mate, (tx) => openVote(tx, hub, { action: "remove_member", targetUserId: me })) : null;
      await leave(me, hub);
      await edit(mate, { ...task, version: await version("hub_tasks", task) }, { title: "Bí mật của nhóm" });
      if (vote) {
        for (const user of [mate, other]) await withActor(user, (tx) => castBallot(tx, vote.id, "yes")).catch(() => {});
        expect((await admin`select status from app.hub_members where hub_id = ${hub} and user_id = ${me}`)[0].status).toBe("removed");
      } else {
        await leave(other, hub);
        await leave(mate, hub);
        await admin`update app.hubs set purge_after = now() where id = ${hub}`;
        await JOBS.purge_hub({ hubId: hub });
        expect(await admin`select 1 from app.hubs where id = ${hub}`).toHaveLength(0);
      }
      expect(await getBlock(me, past), how).toMatchObject({ taskTitle: "ERD" });
    }
  });

  it("bị biểu quyết đưa ra", async () => {
    await ended(async ({ me, mate, other, hub }) => {
      const vote = await withActor(mate, (tx) => openVote(tx, hub, { action: "remove_member", targetUserId: me }));
      for (const user of [mate, other]) await withActor(user, (tx) => castBallot(tx, vote.id, "yes")).catch(() => {});
      expect((await admin`select status from app.hub_members where hub_id = ${hub} and user_id = ${me}`)[0].status).toBe("removed");
    });
  });

  it("task vào thùng rác: phiên tương lai của mọi người mất; khôi phục task không trả lại phiên, task lại chờ xếp lịch", async () => {
    const { me, mate, task, running, future, theirs } = await ended(({ other, task }) => trash(other, task));
    expect((await rowOf(theirs)).deleted).toBe(true);
    expect((await unscheduled(me)).items).toEqual([]);
    await withActor(mate, (tx) => restoreHubTask(tx, task.id));
    expect((await rowOf(future)).deleted).toBe(true);
    expect((await unscheduled(me)).items).toEqual([]); // phiên đang chạy vẫn là của task này
    await ok(me, "DELETE", `/time-blocks/${running.id}`, undefined, { version: 1 });
    expect((await unscheduled(me)).items.map(({ id }) => id)).toEqual([task.id]);
  });

  it("Hub bị xóa, rồi task và Hub bị xóa hẳn: phiên đã qua vẫn còn và đọc được", async () => {
    const { me, hub, past } = await ended(async ({ mate, other, me, hub }) => {
      const vote = await withActor(mate, (tx) => openVote(tx, hub, { action: "delete_hub" }));
      for (const user of [mate, other, me]) await withActor(user, (tx) => castBallot(tx, vote.id, "yes")).catch(() => {});
      expect((await admin`select deleted_at from app.hubs where id = ${hub}`)[0].deleted_at).not.toBeNull();
    });
    await admin`update app.hubs set purge_after = now() where id = ${hub}`;
    await JOBS.purge_hub({ hubId: hub });
    expect(await admin`select 1 from app.hub_tasks where hub_id = ${hub}`).toHaveLength(0);
    expect(await getBlock(me, past)).toMatchObject({ taskTitle: "ERD", hub: null });
    await ok(me, "DELETE", `/time-blocks/${past.id}`, undefined, { version: 1 });
  });

  it("người cuối cùng rời rồi khôi phục Hub: việc còn đó, phiên tương lai thì không", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const task = await newTask(me, hub, { assignees: people(me) });
    const block = await newBlock(me, task);
    await leave(me, hub);
    expect(await rowOf(block)).toMatchObject({ deleted: true });
    await withActor(me, (tx) => restoreLeftHub(tx, hub));
    expect(await blocks(me)).toEqual([]);
    expect((await unscheduled(me)).items).toHaveLength(1);
  });

  it("task bị xóa hẳn: job chạy được và phiên đã qua vẫn còn", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const task = await newTask(me, hub, { assignees: people(me) });
    const past = await pastBlock(me, task);
    await trash(me, task);
    await admin`update app.hub_tasks set deleted_at = now() - interval '721 hours' where id = ${task.id}`;
    await JOBS.purge_hub_task({ taskId: task.id });
    expect(await admin`select 1 from app.hub_tasks where id = ${task.id}`).toHaveLength(0);
    expect(await getBlock(me, past)).toMatchObject({ taskTitle: "ERD", hub: null });
  });
});

describe("phần việc xong và mở lại", () => {
  it("xong phần của mình thì chỉ phiên tương lai của mình bị ẩn; bỏ dấu thì về giờ cũ, hoặc chưa có chỗ khi giờ đó đã bận", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const task = await newTask(me, hub, { due: { date: "2030-01-09" }, assignees: people(me, mate) });
    const [one, two, past, theirs] = [await newBlock(me, task), await newBlock(me, task, on9("10:00", "11:00")), await pastBlock(me, task), await newBlock(mate, task)];
    await part(me, task, true);
    expect([await rowOf(one), await rowOf(past), await rowOf(theirs)].map(({ placement }) => placement)).toEqual(["hidden", "placed", "placed"]);
    expect(await blocks(me)).toEqual([]);
    expect((await calendar(me)).map(({ kind, completed }) => [kind, completed])).toEqual([["deadline", true]]);
    expect((await calendar(mate)).map(({ kind, completed }) => [kind, completed])).toEqual([["block", false], ["deadline", false]]);
    expect(await addBlock(me, task, on9("14:00", "15:00"))).toMatchObject(failure(409, "TASK_COMPLETED"));
    expect((await unscheduled(me)).items).toEqual([]);
    // Giờ cũ của phiên đầu bị một phiên cá nhân chiếm.
    const own = await withActor(me, (tx) => createTask(tx, { title: "Riêng" }));
    const taken = await withActor(me, (tx) => createBlock(tx, { taskId: own.id, ...on9("08:30", "09:30") }));
    await part(me, task, false);
    expect((await blocks(me)).map(({ id, displaced }) => [id, displaced])).toEqual([[one.id, true], [taken.id, false], [two.id, false]]);
    // Đặt giờ mới cho phiên chưa có chỗ.
    const { version: now } = await getBlock(me, one);
    expect(await ok(me, "PATCH", `/time-blocks/${one.id}`, on9("06:00", "07:00"), { version: now })).toMatchObject({ displaced: false });
  });

  it("task sang Xong rồi mở lại: phần của ai mở lại thì phiên của người đó quay về", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const task = await newTask(me, hub, { assignees: people(me, mate) });
    const [mine, theirs] = [await newBlock(me, task), await newBlock(mate, task)];
    await part(mate, task, true);
    await move(me, task, "done");
    expect([await rowOf(mine), await rowOf(theirs)].map(({ placement }) => placement)).toEqual(["hidden", "hidden"]);
    await move(me, task, "in_progress");
    expect([await rowOf(mine), await rowOf(theirs)].map(({ placement }) => placement)).toEqual(["placed", "hidden"]);
  });

  it("task cá nhân mở lại mà giờ cũ đã có phiên của task nhóm thì chưa có chỗ; phiên của task nhóm không đổi", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const own = await withActor(me, (tx) => createTask(tx, { title: "Riêng" }));
    await withActor(me, (tx) => createBlock(tx, { taskId: own.id, ...on9("08:00", "09:00") }));
    await withActor(me, (tx) => transitionTask(tx, own.id, 1, "completed"));
    const block = await newBlock(me, await newTask(me, hub, { assignees: people(me) }));
    expect(await withActor(me, (tx) => transitionTask(tx, own.id, 2, "todo"))).toMatchObject({ displacedBlocks: 1 });
    expect(await getBlock(me, block)).toEqual(block);
  });

  it("đồng đội đổi tên task: phiên có tên mới mà phiên bản không tăng, nên lần sửa đang gõ dở vẫn lưu được", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const task = await newTask(me, hub, { assignees: people(me) });
    const block = await newBlock(me, task);
    await edit(mate, task, { title: "ERD v2" });
    expect(await ok(me, "PATCH", `/time-blocks/${block.id}`, { locked: true }, { version: 1 })).toMatchObject({ taskTitle: "ERD v2", version: 2 });
  });
});

describe("những nơi khác đọc phiên", () => {
  it("dashboard hiện phiên và lịch họp hôm nay, nhưng số đếm task chỉ là task cá nhân; mục tiêu không đổi", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const { date: today } = localParts(Date.now(), "Asia/Ho_Chi_Minh");
    const task = await newTask(me, hub, { due: { date: today }, assignees: people(me) });
    const goal = await withActor(me, async (tx) => {
      const own = await createTask(tx, { title: "Riêng", due: { date: today } });
      return createGoal(tx, { title: "Đích", period: "week", dueOn: today, subjectIds: [], taskIds: [own.id] });
    });
    const block = await newBlock(me, task, { start: { date: today, time: "00:00" }, end: { date: today, time: "00:30" } });
    const meeting = await meet(me, hub, { start: { date: today, time: "23:00" }, end: { date: addDays(today, 1), time: "01:00" } });
    const board = await ok(me, "GET", "/dashboard");
    expect(board.today).toEqual({ done: 0, total: 1 });
    expect(board.week).toMatchObject({ total: 1 });
    expect(board.schedule.map(({ key }: CalendarItem) => key)).toEqual([`block:${block.id}`, `hub-event:${meeting.id}`]);
    expect(await withActor(me, (tx) => getGoal(tx, goal.id))).toEqual(goal);
  });

  it("lưu lịch thi báo trùng với lịch họp và phiên của task nhóm", async () => {
    const [me] = await createProfiles(["Tôi"]);
    const hub = await hubOf(me);
    const block = await newBlock(me, await newTask(me, hub, { assignees: people(me) }));
    const meeting = await meet(me, hub);
    const { warnings } = await withActor(me, async (tx) => {
      const subject = await createSubject(tx, { name: "Lý", color: "exams", newSemester: { name: "HK" } });
      return createExam(tx, { title: "Thi", subjectId: subject.id, start: at("2030-01-09 08:00"), durationMin: 90 });
    });
    expect(warnings.map(({ type, id, title }) => ({ type, id, title }))).toEqual([
      { type: "block", id: block.id, title: "ERD" }, { type: "hub_event", id: meeting.id, title: "Họp" }]);
  });

  it("GET /calendar/unscheduled: task cá nhân và phần việc nhóm còn mở, chưa có phiên sắp tới; hạn gần trước; tối đa 100", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(me, mate);
    const near = await newTask(me, hub, { title: "gần", due: { date: "2030-01-02" }, estimatedMin: 60, assignees: people(me) });
    await newTask(me, hub, { title: "của bạn", assignees: people(mate) });
    const placed = await newTask(me, hub, { title: "đã xếp", assignees: people(me) });
    const gone = await newTask(me, hub, { title: "phiên đã qua", assignees: people(me) });
    const block = await newBlock(me, placed);
    await pastBlock(me, gone);
    const own = await withActor(me, async (tx) => {
      const subject = await createSubject(tx, { name: "Lý", color: "exams", newSemester: { name: "HK" } });
      const done = await createTask(tx, { title: "xong" });
      await transitionTask(tx, done.id, 1, "completed");
      return createTask(tx, { title: "riêng", subjectId: subject.id, due: { date: "2030-01-03" }, estimatedMin: 30 });
    });
    const list = await unscheduled(me);
    expect(list.total).toBe(3);
    expect(list.items).toEqual([
      { source: "hub_task", id: near.id, title: "gần", priority: "medium", dueAt: near.dueAt, estimatedMin: 60, remainingMin: null, subjectId: null,
        color: "hub", hub: { id: hub, name: "Nhóm", color: "hub" }, version: 1 },
      { source: "task", id: own.id, title: "riêng", priority: "medium", dueAt: own.dueAt, estimatedMin: 30, remainingMin: 30, subjectId: own.subjectId,
        color: "exams", hub: null, version: 1 },
      expect.objectContaining({ id: gone.id }),
    ]);
    // Bỏ phiên thì task quay lại danh sách.
    await ok(me, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 1 });
    expect((await unscheduled(me)).items.map(({ title }) => title)).toEqual(["gần", "riêng", "phiên đã qua", "đã xếp"]);
    await admin`insert into app.tasks (owner_id, title) select ${me}, 'x' from generate_series(1, 120)`;
    const full = await unscheduled(me);
    expect([full.items.length, full.total]).toEqual([100, 124]);
  });
});

describe("plan_rev", () => {
  it("tăng cho đúng người có lịch vừa đổi, và mỗi lệnh chỉ một lần", async () => {
    const [me, mate, other] = await createProfiles(["Tôi", "Bạn", "Khác"]);
    const hub = await hubOf(me, mate, other), all = [me, mate, other];
    let task = {} as HubTaskDTO, meeting = {} as HubEventDTO;
    const steps: [string, () => Promise<unknown>, string[]][] = [
      ["tạo và giao", async () => { task = await newTask(mate, hub, { assignees: people(me) }); }, ["1/1", "1/0", "1/0"]],
      ["đổi tên", async () => { task = await edit(mate, task, { title: "x" }); }, ["1/0", "1/0", "1/0"]],
      ["ngày dự kiến", async () => { task = await edit(mate, task, { planned: on9("08:00", "09:00") }); }, ["1/0", "1/0", "1/0"]],
      ["đổi hạn", async () => { task = await edit(mate, task, { due: { date: "2030-01-09" } }); }, ["1/1", "1/0", "1/0"]],
      ["đổi người", async () => { task = await edit(mate, task, { assignees: people(other) }); }, ["1/1", "1/0", "1/1"]],
      ["đổi cột", () => move(other, task, "in_progress"), ["1/0", "1/0", "1/0"]],
      ["xong", () => move(other, task, "done"), ["1/0", "1/0", "1/1"]],
      ["xóa", () => trash(me, task), ["1/0", "1/0", "1/1"]],
      ["khôi phục", () => withActor(me, (tx) => restoreHubTask(tx, task.id)), ["1/0", "1/0", "1/1"]],
      ["rời khi Hub chưa có lịch họp", () => leave(mate, hub), ["1/0", "1/0", "1/0"]],
      ["thêm họp", async () => { meeting = await meet(me, hub); }, ["1/1", "0/0", "1/1"]],
      ["sửa họp", () => ok(other, "PATCH", `/hub-events/${meeting.id}`, { title: "y" }, { version: 1 }), ["1/1", "0/0", "1/1"]],
      ["rời khi có lịch họp", () => leave(other, hub), ["1/0", "0/0", "1/1"]],
      ["người cuối rời", () => leave(me, hub), ["1/1", "0/0", "0/0"]],
      ["khôi phục Hub", () => withActor(me, (tx) => restoreLeftHub(tx, hub)), ["1/1", "0/0", "0/0"]],
    ];
    for (const [name, run, expected] of steps) expect(await bumps(all, run), name).toEqual(expected);
  });
});

describe("plan_rev khi rời", () => {
  it("rời khi chỉ còn phần đã xong, Hub không có lịch họp: task biến khỏi lịch của người đó nên vẫn tăng", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(mate, me);
    await part(me, await newTask(mate, hub, { assignees: people(me) }), true);
    expect(await bumps([me, mate], () => leave(me, hub))).toEqual(["1/1", "1/0"]);
  });
});

describe("nhóm không suy ra được lịch riêng", () => {
  it("mọi thứ nhóm đọc được giống hệt nhau dù một người có phiên, phiên trùng lịch họp, hay không có gì", async () => {
    const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
    const hub = await hubOf(mate, me);
    const task = await newTask(mate, hub, { due: { date: "2030-01-09" }, assignees: people(me) });
    const meeting = await meet(mate, hub);
    const seen = () => withActor(mate, async (tx) => JSON.stringify([
      await getWork(tx, hub), await getOverview(tx, hub), await listActivity(tx, hub), await listNotifications(tx),
    ])).then(async (text) => [text, await hubCalendar(mate, hub), await ok(mate, "GET", `/hub-tasks/${task.id}`)]);
    const before = await seen();
    expect(await bumps([mate], async () => {
      const block = await newBlock(me, task);
      await newBlock(me, task, on9("10:00", "11:00"));
      await ok(me, "PATCH", `/time-blocks/${block.id}`, on9("08:45", "09:45"), { version: 1 });
      await ok(me, "DELETE", `/time-blocks/${block.id}`, undefined, { version: 2 });
    })).toEqual(["0/0"]);
    expect(await seen()).toEqual(before);
    expect(await withActor(mate, (tx) => tx`select 1 from app.time_blocks`)).toHaveLength(0);
    // Lịch họp đè lên phiên của người khác: vẫn lưu, câu trả lời không nói gì; chỉ người đó thấy trùng.
    const moved = await call(mate, "PATCH", `/hub-events/${meeting.id}`, on9("10:00", "11:00"), { version: 1 });
    expect(moved).toEqual({ status: 200, data: { ...meeting, startAt: "2030-01-09T03:00:00.000Z", endAt: "2030-01-09T04:00:00.000Z", version: 2 }, error: undefined });
    expect((await blocks(me)).map(({ conflict }) => conflict)).toEqual(["OVERLAP"]);
  });

  it("gỡ người có phiên và người không có phiên để lại nhật ký, thông báo và câu trả lời như nhau", async () => {
    const traces = [];
    for (const withBlock of [true, false]) {
      const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
      const hub = await hubOf(mate, me);
      const task = await newTask(mate, hub, { assignees: people(me, mate) });
      if (withBlock) await newBlock(me, task);
      const answer = await assign(mate, task, mate);
      const names: [string, string][] = [[me, "ME"], [mate, "MATE"], [hub, "HUB"], [task.id, "TASK"]];
      const text = JSON.stringify([
        { ...answer, createdAt: "" },
        await admin`select actor_id, action, resource_type, resource_id, diff from app.activity_logs where hub_id = ${hub} order by id`,
        await admin`select user_id, kind, data from app.notifications where hub_id = ${hub} order by created_at`,
      ]);
      traces.push(names.reduce((all, [id, name]) => all.replaceAll(id, name), text));
    }
    expect(traces[0]).toBe(traces[1]);
  });
});

describe("chạy song song", () => {
  const future = (user: string, task: Id) => admin`
    select 1 from app.time_blocks where user_id = ${user} and hub_task_id = ${task.id} and deleted_at is null and start_at > now()`;

  it("gỡ người và tạo phiên cùng lúc: tạo trước thì phiên bị dọn, gỡ trước thì tạo bị từ chối", async () => {
    for (const createFirst of [true, false]) {
      const [me, mate] = await createProfiles(["Tôi", "Bạn"]);
      const hub = await hubOf(mate, me);
      const task = await newTask(mate, hub, { assignees: people(me) });
      const create = () => addBlock(me, task);
      const remove = () => call(mate, "PATCH", `/hub-tasks/${task.id}`, { assignees: [] }, { version: 1 });
      const hold = (tx: Parameters<Parameters<typeof queued>[0]>[0]) => tx`select 1 from app.user_state where user_id = ${me} for update`;
      const statuses = (await queued(hold, createFirst ? [create, remove] : [remove, create])).map(({ status }) => status);
      expect(statuses).toEqual(createFirst ? [200, 200] : [200, 422]);
      expect(await future(me, task)).toHaveLength(0);
    }
  });

  it("40 lệnh trộn nhau trên hai Hub chung thành viên: không deadlock, không phiên tương lai nào của người không được giao", async () => {
    const team = await createProfiles(["Một", "Hai", "Ba", "Bốn"]);
    const [first, , , last] = team;
    const pair = [await hubOf(first, ...team.slice(1)), await hubOf(last, ...team.slice(0, 3))];
    const setup = await Promise.all(pair.map(async (hub) => {
      const { code } = await withCode(first, hub, await withActor(first, (tx) => createInvite(tx, hub, 7)));
      const tasks: HubTaskDTO[] = [];
      for (let i = 0; i < 4; i++) tasks.push(await newTask(first, hub, { title: `T${i}`, assignees: people(...team) }));
      return { hub, code: code!, tasks };
    }));
    const quiet = (run: Promise<unknown>) => run.then(() => 200, (error) => error.status ?? String(error));
    const runs = Array.from({ length: 40 }, (_, i) => {
      const { hub, code, tasks } = setup[i % 2], user = team[Math.floor(i / 2) % 4], task = tasks[i % 4];
      const day = `2030-02-${String(1 + (i % 28)).padStart(2, "0")}`;
      const status = (answer: Promise<{ status: number }>) => answer.then((one) => one.status);
      switch (Math.floor(i / 2) % 7) {
        case 0: case 3: return () => status(addBlock(user, task, span(`${day} 08:00`, `${day} 09:00`)));
        case 1: return () => status(call(user, "PATCH", `/hub-tasks/${task.id}`, { assignees: people(first) }, { version: task.version }));
        case 2: return () => quiet(leave(last, hub));
        case 4: return () => status(call(user, "PUT", `/hub-tasks/${task.id}/part`, { done: i % 3 > 0 }));
        case 5: return () => status(call(user, "POST", `/hubs/${hub}/events`, { title: "Họp", ...span(`${day} 08:30`, `${day} 09:30`) }));
        default: return () => quiet(withActor(last, (tx) => joinHub(tx, code)));
      }
    });
    for (const status of await Promise.all(runs.map((run) => run()))) expect([200, 403, 404, 409, 422]).toContain(status);
    const strays = await admin`
      select b.id from app.time_blocks b where b.user_id = any(${team}::uuid[]) and b.deleted_at is null and b.start_at > now() and not exists (
        select 1 from app.hub_assignments x join app.hub_members m on m.hub_id = x.hub_id and m.user_id = x.user_id
        where x.task_id = b.hub_task_id and x.user_id = b.user_id and x.withdrawn_at is null and m.status = 'active'
          and x.done = (b.placement = 'hidden'))`;
    expect(strays).toEqual([]);
  }, 30_000);
});

describe("GET /calendar/day với task nhóm", () => {
  it("phần của mình nằm trong ngày của hạn, và sang nhóm đã xong khi tick", async () => {
    const hub = await hubOf(a, b);
    const task: Versioned = await ok(a, "POST", `/hubs/${hub}/tasks`, { title: "Phần của An", assignees: [{ userId: a }], due: { date: "2091-05-02" } });
    const mine = async () => (await ok(a, "GET", "/calendar/day?date=2091-05-02")).items.map(({ title, group }: { title: string; group: string }) => [title, group]);
    expect(await mine()).toEqual([["Phần của An", "day"]]);
    await ok(a, "PUT", `/hub-tasks/${task.id}/part`, { done: true });
    expect(await mine()).toEqual([["Phần của An", "done"]]);
  });
});
