import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as taskRoute from "@/app/api/v1/hub-tasks/[id]/route";
import * as moveRoute from "@/app/api/v1/hub-tasks/[id]/move/route";
import * as partRoute from "@/app/api/v1/hub-tasks/[id]/part/route";
import * as restoreRoute from "@/app/api/v1/hub-tasks/[id]/restore/route";
import * as sprintsRoute from "@/app/api/v1/hubs/[id]/sprints/route";
import * as tasksRoute from "@/app/api/v1/hubs/[id]/tasks/route";
import * as trashRoute from "@/app/api/v1/hubs/[id]/trash/route";
import * as workRoute from "@/app/api/v1/hubs/[id]/work/route";
import * as completeRoute from "@/app/api/v1/sprints/[id]/complete/route";
import * as reopenRoute from "@/app/api/v1/sprints/[id]/reopen/route";
import * as sprintRoute from "@/app/api/v1/sprints/[id]/route";
import * as startRoute from "@/app/api/v1/sprints/[id]/start/route";
import { JOBS } from "@/jobs";
import type { HubTaskDTO, SprintDTO, TrashedTaskDTO, WorkDTO } from "@/modules/hub-tasks/domain";
import { createHub, createInvite, joinHub, leaveHub, listActivity, restoreLeftHub, withCode } from "@/modules/hubs/service";
import { activityText } from "@/modules/hubs/text";
import { castBallot, openVote } from "@/modules/hubs/vote-service";
import { listNotifications } from "@/modules/notifications/service";
import { createHubTask } from "@/modules/hub-tasks/service";
import { createTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: [RegExp, Partial<Record<string, RouteHandler>>][] = [
  [/^\/hubs\/(?<id>[^/]+)\/work$/, workRoute],
  [/^\/hubs\/(?<id>[^/]+)\/tasks$/, tasksRoute],
  [/^\/hubs\/(?<id>[^/]+)\/trash$/, trashRoute],
  [/^\/hubs\/(?<id>[^/]+)\/sprints$/, sprintsRoute],
  [/^\/hub-tasks\/(?<id>[^/]+)$/, taskRoute],
  [/^\/hub-tasks\/(?<id>[^/]+)\/move$/, moveRoute],
  [/^\/hub-tasks\/(?<id>[^/]+)\/part$/, partRoute],
  [/^\/hub-tasks\/(?<id>[^/]+)\/restore$/, restoreRoute],
  [/^\/sprints\/(?<id>[^/]+)$/, sprintRoute],
  [/^\/sprints\/(?<id>[^/]+)\/start$/, startRoute],
  [/^\/sprints\/(?<id>[^/]+)\/complete$/, completeRoute],
  [/^\/sprints\/(?<id>[^/]+)\/reopen$/, reopenRoute],
];

let [a, b, c, d]: string[] = [];
beforeAll(async () => {
  [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
});
const hubs: string[] = [];
afterAll(async () => {
  // `cleanup` chỉ tìm được job của những Hub còn tồn tại; ở đây có Hub đã bị xóa hẳn.
  await admin`delete from app.jobs where payload ->> 'hubId' = any(${hubs}::text[])`;
  await cleanup();
});

type Options = { version?: number; key?: string };
async function call(user: string, method: string, path: string, body?: unknown, { version, key }: Options = {}) {
  const [pattern, handlers] = ROUTES.find(([regex]) => regex.test(path))!;
  const params = { ...pattern.exec(path)!.groups };
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", key ?? randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const request = new Request(`http://studyos.test/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await actor.run(user, () => handlers[method]!(request, { params: Promise.resolve(params) }));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}
async function ok(...args: Parameters<typeof call>) {
  const { status, data, error } = await call(...args);
  expect({ status, error }).toEqual({ status: 200, error: undefined });
  return data;
}
/** Mã lỗi, hoặc undefined khi chạy được. */
const codeOf = async (...args: Parameters<typeof call>): Promise<string | undefined> => (await call(...args)).error?.code;
/** Các trường sai của lỗi 422. */
const badFields = async (...args: Parameters<typeof call>) => {
  const { status, error } = await call(...args);
  return [status, Object.keys(error?.details?.fields ?? {})];
};

type Id = { id: string };
/** Người đầu tạo Hub; những người khác được thêm thẳng, để không có thông báo nào khác. */
async function hubOf(first: string, ...others: string[]): Promise<string> {
  const { id } = await withActor(first, (tx) => createHub(tx, { name: "Nhóm", color: "hub" }));
  hubs.push(id);
  await admin`insert into app.hub_members (hub_id, user_id) select ${id}, unnest(${others}::uuid[])`;
  return id;
}
const people = (...users: string[]) => users.map((userId) => ({ userId }));
const newTask = (user: string, hub: string, fields: object = {}): Promise<HubTaskDTO> => ok(user, "POST", `/hubs/${hub}/tasks`, { title: "Task", ...fields });
const newSprint = (user: string, hub: string, name = "Sprint"): Promise<SprintDTO> =>
  ok(user, "POST", `/hubs/${hub}/sprints`, { name, startOn: "2027-01-04", endOn: "2027-01-17" });
const move = (user: string, task: Id, body: object): Promise<HubTaskDTO> => ok(user, "POST", `/hub-tasks/${task.id}/move`, body);
const tryMove = (user: string, task: Id, body: object) => codeOf(user, "POST", `/hub-tasks/${task.id}/move`, body);
const edit = (user: string, task: Id & { version: number }, body: object): Promise<HubTaskDTO> =>
  ok(user, "PATCH", `/hub-tasks/${task.id}`, body, { version: task.version });
const part = (user: string, task: Id, done: boolean): Promise<HubTaskDTO> => ok(user, "PUT", `/hub-tasks/${task.id}/part`, { done });
const start = (user: string, sprint: Id): Promise<SprintDTO> => ok(user, "POST", `/sprints/${sprint.id}/start`);
const complete = (user: string, sprint: Id, moveTo: string | null = null): Promise<SprintDTO> => ok(user, "POST", `/sprints/${sprint.id}/complete`, { moveTo });
const work = (user: string, hub: string): Promise<WorkDTO> => ok(user, "GET", `/hubs/${hub}/work`);
const find = async (hub: string, task: Id, user = a) => (await work(user, hub)).tasks.find(({ id }) => id === task.id)!;
const titles = async (hub: string) => (await work(a, hub)).tasks.map(({ title }) => title).join(" ");
const leave = (user: string, hub: string) => withActor(user, (tx) => leaveHub(tx, hub));
const log = async (hub: string) =>
  (await admin`select action, diff from app.activity_logs where hub_id = ${hub} and action <> 'hub_created' order by id`).map((row) => ({ ...row }));
const notices = async (user: string, hub: string) =>
  (await admin`select kind, data ->> 'title' as title from app.notifications where user_id = ${user} and hub_id = ${hub} order by created_at, id`)
    .map(({ kind, title }) => `${kind} ${title}`);

async function bumps(users: string[], run: () => Promise<unknown>): Promise<number[]> {
  const read = async () => new Map((await admin`
    select user_id, sync_rev::int as rev from app.user_state where user_id = any(${users}::uuid[])`).map(({ user_id, rev }) => [user_id, rev]));
  const before = await read();
  await run();
  const after = await read();
  return users.map((user) => after.get(user) - before.get(user));
}
const race = <T>(hub: string, ...runs: (() => Promise<T>)[]) =>
  queued((tx) => tx`select 1 from app.hubs where id = ${hub} for update`, runs);

describe("tạo, đọc, sửa", () => {
  it("tạo task đầy đủ; người tạo Hub và thành viên thường nhận kết quả giống hệt nhau", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(b, hub);
    const task = await newTask(b, hub, {
      title: "  Vẽ ERD ", description: "Bản đầu", priority: "high", sprintId: sprint.id, due: { date: "2027-01-10" },
      estimatedMin: 90, points: 3, assignees: [{ userId: a, isPrimary: true }, { userId: b }],
    });
    expect(task).toEqual({
      id: expect.any(String), title: "Vẽ ERD", description: "Bản đầu", priority: "high", status: "todo", blockedReason: null,
      sprintId: sprint.id, dueAt: "2027-01-10T16:59:00.000Z", estimatedMin: 90, points: 3, plannedStartAt: null, plannedEndAt: null, needsReassignment: false,
      assignees: [{ userId: a, isPrimary: true, done: false }, { userId: b, isPrimary: false, done: false }],
      labelIds: [], waitsFor: [], openDeps: 0, partsDone: 0, partsTotal: 0, linkCount: 0, fileCount: 0, commentCount: 0,
      createdBy: b, createdAt: expect.any(String), completedAt: null, version: 1,
    });
    expect(sprint).toEqual({
      id: expect.any(String), name: "Sprint", goal: null, startOn: "2027-01-04", endOn: "2027-01-17", state: "upcoming",
      startedAt: null, completedAt: null, summary: null, retro: null, createdAt: expect.any(String), version: 1,
    });
    expect(await work(a, hub)).toEqual({ tasks: [task], sprints: [sprint], labels: [], milestones: [] });
    expect(await work(b, hub)).toEqual(await work(a, hub));
  });

  it.each([
    [{ title: " " }, "title"], [{ title: "x".repeat(201) }, "title"], [{ title: "x", points: 101 }, "points"], [{ title: "x", points: 1.5 }, "points"],
    [{ title: "x", estimatedMin: 0 }, "estimatedMin"], [{ title: "x", status: "done" }, "_"],
    [{ title: "x", assignees: Array.from({ length: 21 }, () => ({ userId: randomUUID() })) }, "assignees"],
    [{ title: "x", assignees: [{ userId: randomUUID() }] }, "assignees"],
    [{ title: "x", sprintId: randomUUID() }, "sprintId"],
  ])("từ chối %j", async (body, field) => {
    const hub = await hubOf(a);
    expect(await badFields(a, "POST", `/hubs/${hub}/tasks`, body)).toEqual([422, [field]]);
    expect((await work(a, hub)).tasks).toEqual([]);
  });

  it("hai người chính, hoặc một người hai lần, bị từ chối", async () => {
    const hub = await hubOf(a, b);
    for (const assignees of [[{ userId: a, isPrimary: true }, { userId: b, isPrimary: true }], people(a, a)]) {
      expect(await badFields(a, "POST", `/hubs/${hub}/tasks`, { title: "x", assignees })).toEqual([422, ["assignees"]]);
    }
  });

  it("sửa: trường không gửi thì giữ nguyên, bản cũ bị từ chối, không đổi gì thì không tăng phiên bản", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { description: "Cũ", points: 5, assignees: people(a) });
    const next = await edit(b, task, { title: "Mới", description: "", due: { date: "2027-02-01", time: "08:00" } });
    expect(next).toEqual({ ...task, title: "Mới", description: null, dueAt: "2027-02-01T01:00:00.000Z", version: 2 });
    expect(await codeOf(a, "PATCH", `/hub-tasks/${task.id}`, { title: "Trễ" }, { version: 1 })).toBe("VERSION_CONFLICT");
    expect(await bumps([a, b], async () => expect(await edit(a, next, { title: "Mới", points: 5 })).toEqual(next))).toEqual([0, 0]);
    expect((await edit(a, next, { due: null, points: null })).dueAt).toBeNull();
  });

  it("sửa danh sách người làm: thêm, bỏ, đổi người chính; phần đã xong của người còn lại được giữ", async () => {
    const hub = await hubOf(a, b, c);
    let task = await newTask(a, hub, { assignees: [{ userId: a, isPrimary: true }, { userId: b }] });
    task = await part(b, task, true);
    task = await edit(c, task, { assignees: [{ userId: b, isPrimary: true }, { userId: c }] });
    expect(task.assignees).toEqual([{ userId: b, isPrimary: true, done: true }, { userId: c, isPrimary: false, done: false }]);
    // Giao lại cho người cũ: cùng một dòng, nên mã của lần giao việc không đổi.
    const rowOfA = () => admin`select id from app.hub_assignments where task_id = ${task.id} and user_id = ${a}`;
    const before = await rowOfA();
    task = await edit(c, task, { assignees: people(a) });
    expect(task.assignees).toEqual([{ userId: a, isPrimary: false, done: false }]);
    expect(await rowOfA()).toEqual(before);
    expect((await edit(a, task, { assignees: [] })).assignees).toEqual([]);
    const [last] = (await log(hub)).slice(-1);
    expect(last).toEqual({ action: "task_assigned", diff: { label: "Task", removed: ["An"] } });
  });
});

describe("quyền", () => {
  it("chỉ người được giao đổi trạng thái, phần việc và lý do bị chặn; sửa, đổi Sprint và thứ tự thì ai cũng được", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(a, hub);
    const [task, other] = [await newTask(a, hub, { assignees: people(b) }), await newTask(a, hub)];
    expect(await call(a, "POST", `/hub-tasks/${task.id}/move`, { status: "in_progress" })).toMatchObject({ status: 403, error: { code: "NOT_ASSIGNEE" } });
    expect(await codeOf(a, "PUT", `/hub-tasks/${task.id}/part`, { done: true })).toBe("NOT_ASSIGNEE");
    expect(await codeOf(a, "PATCH", `/hub-tasks/${task.id}`, { blockedReason: "Chờ" }, { version: 1 })).toBe("NOT_ASSIGNEE");
    // Tự giao cho mình trong cùng lệnh cũng không được: quyền xét theo lúc trước lệnh.
    expect(await codeOf(a, "PATCH", `/hub-tasks/${task.id}`, { blockedReason: "Chờ", assignees: people(a) }, { version: 1 })).toBe("NOT_ASSIGNEE");
    // Cùng cột, dù có gửi kèm tên cột.
    expect(await move(a, other, { status: "todo", before: task.id })).toMatchObject({ version: 1 });
    expect(await move(a, task, { sprintId: sprint.id })).toMatchObject({ sprintId: sprint.id, status: "todo" });
    expect(await move(b, task, { status: "in_progress" })).toMatchObject({ status: "in_progress", sprintId: sprint.id });
    const blocked = await edit(b, await find(hub, task), { blockedReason: " Chờ API " });
    expect(blocked.blockedReason).toBe("Chờ API");
    expect(await edit(a, blocked, { title: "Sửa hộ" })).toMatchObject({ title: "Sửa hộ", blockedReason: "Chờ API" });
  });

  it("task chưa giao ai thì mọi thành viên đổi được trạng thái và lý do bị chặn", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub);
    await edit(b, task, { blockedReason: "Chờ" });
    const done = await move(b, task, { status: "done" });
    expect(done).toMatchObject({ status: "done", completedAt: expect.any(String), blockedReason: null });
    expect(await codeOf(b, "PATCH", `/hub-tasks/${task.id}`, { blockedReason: "x" }, { version: done.version })).toBe("INVALID_TRANSITION");
    expect(await codeOf(b, "PUT", `/hub-tasks/${task.id}/part`, { done: true })).toBe("NOT_ASSIGNEE");
    expect(await move(a, task, { status: "review" })).toMatchObject({ status: "review", completedAt: null });
  });

  it("người ngoài nhận 404 và 0 dòng bằng SQL; app_runtime ghi thẳng vào ba bảng bị từ chối", async () => {
    const hub = await hubOf(a, b);
    const [task, sprint] = [await newTask(a, hub, { assignees: people(a) }), await newSprint(a, hub)];
    await leave(b, hub);
    for (const user of [b, d]) {
      for (const path of ["work", "trash"]) expect(await call(user, "GET", `/hubs/${hub}/${path}`)).toMatchObject({ status: 404 });
      expect(await tryMove(user, task, { status: "done" })).toBe("NOT_FOUND");
      expect(await codeOf(user, "POST", `/sprints/${sprint.id}/start`)).toBe("NOT_FOUND");
      for (const table of ["hub_tasks", "sprints", "hub_assignments"]) {
        expect(await withActor(user, (tx) => tx`select 1 from app.${tx(table)} where hub_id = ${hub}`)).toHaveLength(0);
      }
    }
    const denied = (run: (tx: Tx) => Promise<unknown>) => expect(withActor(a, run)).rejects.toMatchObject({ code: "42501" });
    for (const table of ["hub_tasks", "sprints", "hub_assignments"]) {
      await denied((tx) => tx`update app.${tx(table)} set hub_id = hub_id`);
      await denied((tx) => tx`delete from app.${tx(table)}`);
    }
    await denied((tx) => tx`insert into app.hub_tasks (hub_id, title, rank) values (${hub}, 'x', 1)`);
    await denied((tx) => tx`insert into app.sprints (hub_id, name, start_on, end_on) values (${hub}, 'x', '2027-01-01', '2027-01-02')`);
    await denied((tx) => tx`insert into app.hub_assignments (task_id, hub_id, user_id) values (${task.id}, ${hub}, ${a})`);
    for (const call of ["app.hub_task_lock(null)", "app.hub_rank(null, null, null)", "app.purge_hub_task(null)"]) await denied((tx) => tx.unsafe(`select ${call}`));
  });

  it("không trỏ được sang Hub khác", async () => {
    const [one, two] = [await hubOf(a), await hubOf(a, b)];
    const [task, alien, sprint] = [await newTask(a, one), await newTask(a, two), await newSprint(a, two)];
    expect(await badFields(a, "POST", `/hub-tasks/${task.id}/move`, { sprintId: sprint.id })).toEqual([422, ["sprintId"]]);
    expect(await badFields(a, "PATCH", `/hub-tasks/${task.id}`, { assignees: people(b) }, { version: 1 })).toEqual([422, ["assignees"]]);
    await newTask(a, one, { title: "Cuối" });
    await move(a, task, { before: alien.id }); // mã lạ: về cuối
    expect(await titles(one)).toBe("Cuối Task");
  });
});

describe("nhiều người làm", () => {
  it("chỉ còn phần của mình thì kéo sang Xong là xong; còn phần người khác thì không; kéo khỏi Xong bỏ dấu phần của mình", async () => {
    const hub = await hubOf(a, b, c);
    const task = await newTask(a, hub, { assignees: people(a, b) });
    expect(await tryMove(a, task, { status: "done" })).toBe("PARTS_OPEN");
    expect((await part(b, task, true)).status).toBe("todo");
    const done = await move(a, task, { status: "done" });
    expect(done.assignees.map((one) => one.done)).toEqual([true, true]);
    expect(await codeOf(a, "PUT", `/hub-tasks/${task.id}/part`, { done: false })).toBe("PARTS_OPEN");
    expect(await codeOf(c, "PATCH", `/hub-tasks/${task.id}`, { assignees: people(a, b, c) }, { version: done.version })).toBe("PARTS_OPEN");
    const back = await move(a, task, { status: "in_progress" });
    expect(back.assignees.find(({ userId }) => userId === a)!.done).toBe(false);
    expect(back.assignees.find(({ userId }) => userId === b)!.done).toBe(true);
  });

  it("mọi phần xong không tự đẩy task sang Xong", async () => {
    const hub = await hubOf(a);
    const task = await newTask(a, hub, { assignees: people(a) });
    expect(await part(a, task, true)).toMatchObject({ status: "todo", completedAt: null });
    expect(await bumps([a], () => part(a, task, true))).toEqual([0]);
  });
});

describe("thứ tự", () => {
  it("before: null là cuối, vắng là giữ chỗ, một task là đứng ngay trước nó; đổi thứ tự không tăng phiên bản, không ghi nhật ký", async () => {
    const hub = await hubOf(a, b);
    const [A, B, C] = [await newTask(a, hub, { title: "A" }), await newTask(a, hub, { title: "B" }), await newTask(a, hub, { title: "C" })];
    const lines = (await log(hub)).length;
    await move(b, C, { before: A.id });
    expect(await titles(hub)).toBe("C A B");
    await move(b, C, { before: B.id });
    expect(await titles(hub)).toBe("A C B");
    expect((await move(b, A, { before: null })).version).toBe(1);
    expect(await titles(hub)).toBe("C B A");
    expect(await log(hub)).toHaveLength(lines);
    await move(b, C, { status: "review" });
    expect(await titles(hub)).toBe("C B A");
    // Đã ở đúng chỗ: không ai phải tải lại.
    expect(await bumps([a, b], () => move(b, C, { before: B.id }))).toEqual([0, 0]);
    expect(await bumps([a, b], () => move(b, C, { before: C.id }))).toEqual([0, 0]);
  });

  it("300 lần chèn vào cùng một chỗ vẫn đúng thứ tự và không tăng phiên bản của task khác", async () => {
    const hub = await hubOf(a);
    const [first, last] = [await newTask(a, hub, { title: "đầu" }), await newTask(a, hub, { title: "cuối" })];
    const pair = [await newTask(a, hub, { title: "x" }), await newTask(a, hub, { title: "y" })];
    // x và y thay nhau chui vào ngay trước "cuối", nên khoảng trống giữa hai bên nhỏ đi một nửa sau mỗi lần.
    await withActor(a, async (tx) => {
      for (let i = 0; i < 300; i++) await tx`select app.move_hub_task(${pair[i % 2].id}, null, false, null, true, ${last.id})`;
    });
    expect(await titles(hub)).toBe("đầu x y cuối");
    const rows = await admin`select version::int, rank::text from app.hub_tasks where hub_id = ${hub}`;
    expect(rows.map(({ version }) => version)).toEqual([1, 1, 1, 1]);
    expect(new Set(rows.map(({ rank }) => rank)).size).toBe(4);
    await move(a, first, { before: null });
    expect(await titles(hub)).toBe("x y cuối đầu");
  });

  it("hai người cùng kéo một thẻ: cả hai được nhận, thẻ ở đúng một chỗ", async () => {
    const hub = await hubOf(a, b);
    const [task, other] = [await newTask(a, hub, { title: "T" }), await newTask(a, hub, { title: "U" })];
    await move(a, other, { status: "in_progress" });
    const answers = await race(hub, () => call(a, "POST", `/hub-tasks/${task.id}/move`, { status: "review", before: null }),
      () => call(b, "POST", `/hub-tasks/${task.id}/move`, { status: "in_progress", before: other.id }));
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect((await work(a, hub)).tasks.map(({ title, status }) => `${title} ${status}`)).toEqual(["T in_progress", "U in_progress"]);
  });

  it("kéo tới trước một thẻ vừa bị xóa, hoặc vừa sang cột khác: thẻ về cuối cột đích", async () => {
    const hub = await hubOf(a, b);
    const make = (title: string) => newTask(a, hub, { title });
    const [T, gone, moved] = [await make("T"), await make("xóa"), await make("sang")];
    await make("U");
    const answers = await race(hub, () => call(a, "DELETE", `/hub-tasks/${gone.id}`, undefined, { version: 1 }),
      () => call(b, "POST", `/hub-tasks/${T.id}/move`, { status: "todo", before: gone.id }));
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(await titles(hub)).toBe("sang U T");
    await move(a, moved, { status: "done" });
    const U = (await work(a, hub)).tasks.find(({ title }) => title === "U")!;
    await move(b, U, { status: "todo", before: moved.id });
    expect(await titles(hub)).toBe("sang T U");
  });

  it("gửi lại cùng Idempotency-Key thì không kéo lần nữa", async () => {
    const hub = await hubOf(a, b);
    const [T, U] = [await newTask(a, hub, { title: "T" }), await newTask(a, hub, { title: "U" })];
    const key = randomUUID(), path = `/hub-tasks/${T.id}/move`, body = { status: "review", before: null };
    const first = await ok(a, "POST", path, body, { key });
    await move(b, T, { status: "todo", before: U.id });
    expect(await ok(a, "POST", path, body, { key })).toEqual(first);
    expect((await work(a, hub)).tasks.map(({ title, status }) => `${title} ${status}`)).toEqual(["T todo", "U todo"]);
  });
});

describe("rời Hub", () => {
  it("phần chưa xong được gỡ và task cần giao lại; phần đã xong ở lại; không tự chọn người chính mới; giao cho ai đó thì bỏ dấu", async () => {
    const hub = await hubOf(a, b, c);
    const open = await newTask(a, hub, { title: "dở", assignees: [{ userId: b, isPrimary: true }, { userId: a }] });
    const half = await newTask(a, hub, { title: "xong phần", assignees: [{ userId: b, isPrimary: true }] });
    await part(b, half, true);
    const none = await newTask(a, hub, { title: "khác", assignees: people(a) });
    expect(await bumps([a, b, c, d], () => leave(b, hub))).toEqual([1, 1, 1, 0]);
    expect(await find(hub, open)).toMatchObject({ needsReassignment: true, version: 2, assignees: [{ userId: a, isPrimary: false, done: false }] });
    expect(await find(hub, half)).toMatchObject({ needsReassignment: false, assignees: [{ userId: b, isPrimary: false, done: true }] });
    expect(await find(hub, none)).toEqual(none);
    // Người giữ phần còn lại đã đi, nên ai cũng đưa được task sang Xong.
    expect((await move(c, half, { status: "done" })).status).toBe("done");
    expect(await badFields(a, "PATCH", `/hub-tasks/${open.id}`, { assignees: people(a, b) }, { version: 2 })).toEqual([422, ["assignees"]]);
    expect(await edit(a, await find(hub, open), { assignees: people(a, c) })).toMatchObject({ needsReassignment: false });
  });

  it("chỉ còn những người đang làm: xác nhận lại danh sách cũng bỏ dấu, và đưa task sang Xong cũng vậy", async () => {
    const hub = await hubOf(a, b);
    const [one, two] = [await newTask(a, hub, { assignees: people(a, b) }), await newTask(a, hub, { assignees: people(a, b) })];
    await leave(b, hub);
    expect(await edit(a, await find(hub, one), { assignees: people(a) })).toMatchObject({ needsReassignment: false, version: 3 });
    expect(await move(a, two, { status: "done" })).toMatchObject({ needsReassignment: false });
  });

  it("bị đưa ra bằng biểu quyết cũng vậy; vào lại thì không tự có lại việc", async () => {
    const hub = await hubOf(a, b, c);
    const task = await newTask(a, hub, { assignees: people(c) });
    const vote = await withActor(a, (tx) => openVote(tx, hub, { action: "remove_member", targetUserId: c }));
    expect(await bumps([a, b, c], () => withActor(b, (tx) => castBallot(tx, vote.id, "yes")))).toEqual([1, 1, 1]);
    expect(await find(hub, task)).toMatchObject({ needsReassignment: true, assignees: [] });
    await admin`update app.hub_members set status = 'active', left_at = null where hub_id = ${hub} and user_id = ${c}`;
    expect(await find(hub, task)).toMatchObject({ assignees: [] });
  });

  it("đang kéo thẻ thì bị đưa ra: lệnh kéo bị từ chối, việc được gỡ", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { assignees: people(b) });
    const [, answer] = await race<unknown>(hub, () => leave(b, hub), () => call(b, "POST", `/hub-tasks/${task.id}/move`, { status: "done" }));
    expect(answer).toMatchObject({ status: 404 });
    expect(await find(hub, task)).toMatchObject({ status: "todo", needsReassignment: true, assignees: [] });
  });

  it("người cuối cùng rời rồi khôi phục Hub: task còn nguyên, và việc vẫn là của họ", async () => {
    const hub = await hubOf(a, b);
    await leave(b, hub);
    const task = await newTask(a, hub, { assignees: [{ userId: a, isPrimary: true }] });
    await leave(a, hub);
    expect(await codeOf(a, "GET", `/hubs/${hub}/work`)).toBe("NOT_FOUND");
    expect(await tryMove(a, task, { status: "done" })).toBe("NOT_FOUND");
    await withActor(a, (tx) => restoreLeftHub(tx, hub));
    expect(await find(hub, task)).toEqual(task);
    expect((await log(hub)).map(({ action }) => action)).not.toContain("tasks_unassigned");
  });

  it("nhật ký nói những task nào vừa mất người làm; không kể phần đã xong và task trong thùng rác", async () => {
    const hub = await hubOf(a, b, c);
    await newTask(a, hub, { title: "ERD", assignees: people(b) });
    await newTask(a, hub, { title: "API", assignees: people(b, a) });
    await newTask(a, hub, { title: "khác", assignees: people(a) });
    const gone = await newTask(a, hub, { title: "xóa", assignees: people(b) });
    await ok(a, "DELETE", `/hub-tasks/${gone.id}`, undefined, { version: 1 });
    await part(b, await newTask(a, hub, { title: "xong phần", assignees: people(b) }), true);
    await leave(b, hub);
    const rows = await withActor(a, (tx) => listActivity(tx, hub));
    const row = rows.items.find(({ action }) => action === "tasks_unassigned")!;
    expect(row).toMatchObject({ resourceName: "Bình", diff: { tasks: ["ERD", "API"], count: 2 } });
    expect(activityText(row, a).text).toBe("Bình không còn làm “ERD”, “API”. Cần giao lại.");
    await leave(c, hub); // không có việc gì
    expect((await log(hub)).filter(({ action }) => action === "tasks_unassigned")).toHaveLength(1);
  });

  it("mất nhiều việc thì nhật ký nêu 20 tên và số còn lại", async () => {
    const hub = await hubOf(a, b);
    await withActor(a, async (tx) => {
      for (let i = 1; i <= 22; i++) await createHubTask(tx, hub, { title: `T${i}`, assignees: people(b) });
    });
    await leave(b, hub);
    const { diff } = (await log(hub)).find(({ action }) => action === "tasks_unassigned")!;
    expect([diff.tasks.length, diff.tasks[0], diff.count]).toEqual([20, "T1", 22]);
  });
});

describe("Sprint", () => {
  it("bắt đầu, kết thúc với số liệu được chốt, mở lại; mỗi Hub chỉ một Sprint đang chạy", async () => {
    const hub = await hubOf(a, b);
    const [one, two] = [await newSprint(a, hub, "Một"), await newSprint(a, hub, "Hai")];
    const make = (title: string, points: number | null) => newTask(a, hub, { title, points, sprintId: one.id });
    const [done, open, trashed] = [await make("xong", 3), await make("dở", 5), await make("rác", 8)];
    await make("không điểm", null);
    await move(b, done, { status: "done" });
    await ok(a, "DELETE", `/hub-tasks/${trashed.id}`, undefined, { version: 1 });
    expect(await start(b, one)).toMatchObject({ state: "active", startedAt: expect.any(String), version: 2 });
    expect(await codeOf(a, "POST", `/sprints/${two.id}/start`)).toBe("SPRINT_ACTIVE");
    expect(await codeOf(a, "POST", `/sprints/${one.id}/start`)).toBe("INVALID_TRANSITION");
    expect(await codeOf(a, "POST", `/sprints/${two.id}/complete`, { moveTo: null })).toBe("INVALID_TRANSITION");
    expect(await badFields(a, "POST", `/sprints/${one.id}/complete`, { moveTo: one.id })).toEqual([422, ["moveTo"]]);
    expect(await badFields(a, "POST", `/sprints/${one.id}/complete`, { moveTo: randomUUID() })).toEqual([422, ["moveTo"]]);
    const ended = await complete(b, one, two.id);
    expect(ended).toMatchObject({ state: "completed", summary: { total: 3, done: 1, points: 8, donePoints: 3 }, completedAt: expect.any(String) });
    expect(await find(hub, done)).toMatchObject({ sprintId: one.id });
    expect(await find(hub, open)).toMatchObject({ sprintId: two.id, status: "todo", version: 2 });
    // Task trong thùng rác cũng đi theo, nên khôi phục không đưa nó về Sprint đã xong.
    expect(await ok(a, "POST", `/hub-tasks/${trashed.id}/restore`)).toMatchObject({ sprintId: two.id });

    for (const body of [{ sprintId: one.id }, { sprintId: one.id, status: "done" }]) expect(await tryMove(a, open, body)).toBe("SPRINT_CLOSED");
    expect(await codeOf(a, "POST", `/hubs/${hub}/tasks`, { title: "x", sprintId: one.id })).toBe("SPRINT_CLOSED");
    await start(a, two);
    expect(await codeOf(a, "POST", `/sprints/${two.id}/complete`, { moveTo: one.id })).toBe("SPRINT_CLOSED");
    expect(await codeOf(a, "POST", `/sprints/${one.id}/reopen`)).toBe("SPRINT_ACTIVE");
    await complete(a, two);
    expect(await find(hub, open)).toMatchObject({ sprintId: null });
    expect(await ok(a, "POST", `/sprints/${one.id}/reopen`)).toMatchObject({ state: "active", summary: null, completedAt: null });
    expect(await find(hub, open)).toMatchObject({ sprintId: null });
  });

  it("mở lại một task đã xong của Sprint đã xong thì nó về Backlog, không kẹt ở đó", async () => {
    const hub = await hubOf(a);
    const sprint = await newSprint(a, hub);
    const task = await newTask(a, hub, { sprintId: sprint.id });
    await move(a, task, { status: "done" });
    await start(a, sprint);
    await complete(a, sprint);
    expect(await move(a, task, { before: null, sprintId: sprint.id })).toMatchObject({ sprintId: sprint.id });
    expect(await move(a, task, { status: "todo" })).toMatchObject({ status: "todo", sprintId: null });
  });

  it("đưa task vào đúng lúc Sprint kết thúc: task không kẹt trong Sprint đã xong, dù lệnh nào tới trước", async () => {
    for (const first of ["move", "complete"]) {
      const hub = await hubOf(a, b);
      const [sprint, task] = [await newSprint(a, hub), await newTask(a, hub)];
      await start(a, sprint);
      const runs = [
        () => call(b, "POST", `/hub-tasks/${task.id}/move`, { sprintId: sprint.id }),
        () => call(a, "POST", `/sprints/${sprint.id}/complete`, { moveTo: null }),
      ];
      const answers = await race(hub, ...(first === "move" ? runs : runs.reverse()));
      expect(answers.map(({ error }) => error?.code)).toEqual([undefined, first === "move" ? undefined : "SPRINT_CLOSED"]);
      expect(await find(hub, task)).toMatchObject({ sprintId: null });
    }
  });

  it("sửa và xóa: chỉ xóa được Sprint chưa bắt đầu, task của nó về Backlog", async () => {
    const hub = await hubOf(a, b);
    const [sprint, other] = [await newSprint(a, hub), await newSprint(a, hub)];
    const task = await newTask(a, hub, { sprintId: sprint.id });
    const patch = (body: object, version = 1) => [b, "PATCH", `/sprints/${sprint.id}`, body, { version }] as const;
    expect(await badFields(...patch({ endOn: "2027-01-01" }))).toEqual([422, ["endOn"]]);
    expect(await badFields(...patch({ endOn: "2028-01-05" }))).toEqual([422, ["endOn"]]);
    expect(await badFields(b, "POST", `/hubs/${hub}/sprints`, { name: "x", startOn: "2027-01-04", endOn: "2027-01-03" })).toEqual([422, ["endOn"]]);
    expect(await ok(...patch({ goal: "Xong báo cáo", endOn: "2028-01-04" }))).toMatchObject({ goal: "Xong báo cáo", endOn: "2028-01-04", name: "Sprint", version: 2 });
    expect(await codeOf(...patch({ name: "Trễ" }))).toBe("VERSION_CONFLICT");
    expect(await codeOf(a, "DELETE", `/sprints/${sprint.id}`, undefined, { version: 1 })).toBe("VERSION_CONFLICT");
    await ok(b, "DELETE", `/sprints/${sprint.id}`, undefined, { version: 2 });
    expect(await work(a, hub)).toMatchObject({ sprints: [other], tasks: [{ id: task.id, sprintId: null, version: 2 }] });
    await start(a, other);
    expect(await codeOf(a, "DELETE", `/sprints/${other.id}`, undefined, { version: 2 })).toBe("INVALID_TRANSITION");
  });
});

describe("giới hạn", () => {
  it("1000 task sống và 100 Sprint mỗi Hub; task trong thùng rác không tính, nhưng khôi phục thì có", async () => {
    const hub = await hubOf(a);
    const old = await newTask(a, hub);
    await ok(a, "DELETE", `/hub-tasks/${old.id}`, undefined, { version: 1 });
    await admin`insert into app.hub_tasks (hub_id, title, rank) select ${hub}, 'T' || n, n from generate_series(1, 999) n`;
    await admin`insert into app.sprints (hub_id, name, start_on, end_on) select ${hub}, 'S' || n, '2027-01-01', '2027-01-02' from generate_series(1, 99) n`;
    await newSprint(a, hub);
    expect(await codeOf(a, "POST", `/hubs/${hub}/sprints`, { name: "x", startOn: "2027-01-04", endOn: "2027-01-05" })).toBe("HUB_TASK_LIMIT");
    // Sprint đã xong không tính.
    await admin`
      update app.sprints set state = 'completed', started_at = now(), completed_at = now(), summary = '{}' where hub_id = ${hub} and name = 'S1'`;
    await newSprint(a, hub);
    expect(await codeOf(a, "POST", `/hubs/${hub}/sprints`, { name: "x", startOn: "2027-01-04", endOn: "2027-01-05" })).toBe("HUB_TASK_LIMIT");
    await newTask(a, hub);
    expect(await codeOf(a, "POST", `/hubs/${hub}/tasks`, { title: "x" })).toBe("HUB_TASK_LIMIT");
    expect(await codeOf(a, "POST", `/hub-tasks/${old.id}/restore`)).toBe("HUB_TASK_LIMIT");
  });
});

describe("thùng rác", () => {
  const age = (task: Id) => admin`update app.hub_tasks set deleted_at = now() - interval '721 hours' where id = ${task.id}`;

  it("xóa cần đúng phiên bản; khôi phục về chỗ cũ; khôi phục lần nữa không đổi gì", async () => {
    const hub = await hubOf(a, b);
    const [T] = [await newTask(a, hub, { title: "T", assignees: people(a) }), await newTask(a, hub, { title: "U" })];
    expect(await codeOf(b, "DELETE", `/hub-tasks/${T.id}`, undefined, { version: 9 })).toBe("VERSION_CONFLICT");
    expect(await ok(b, "DELETE", `/hub-tasks/${T.id}`, undefined, { version: 1 })).toBeNull();
    expect(await titles(hub)).toBe("U");
    expect(await tryMove(a, T, { status: "done" })).toBe("NOT_FOUND");
    const trash: TrashedTaskDTO[] = await ok(b, "GET", `/hubs/${hub}/trash`);
    expect(trash).toEqual([{ id: T.id, title: "T", status: "todo", deletedAt: expect.any(String), purgeAfter: expect.any(String) }]);
    expect(Date.parse(trash[0].purgeAfter) - Date.parse(trash[0].deletedAt)).toBe(30 * 86_400_000);
    const back = await ok(b, "POST", `/hub-tasks/${T.id}/restore`);
    expect(back).toEqual({ ...T, version: 3 });
    expect(await bumps([a, b], () => ok(a, "POST", `/hub-tasks/${T.id}/restore`))).toEqual([0, 0]);
    expect(await titles(hub)).toBe("T U");
  });

  it("người rời khi task ở thùng rác: khôi phục thì task cần giao lại", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { assignees: people(b) });
    await ok(a, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: 1 });
    await leave(b, hub);
    expect(await ok(a, "POST", `/hub-tasks/${task.id}/restore`)).toMatchObject({ needsReassignment: true, assignees: [] });
  });

  it("sau 30 ngày job xóa hẳn; chưa đến hạn, đã khôi phục, hoặc xóa lại thì không; nhật ký vẫn đọc được tên", async () => {
    const hub = await hubOf(a, b);
    const task = await newTask(a, hub, { title: "Tạm", assignees: people(a) });
    const purge = () => JOBS.purge_hub_task({ taskId: task.id, hubId: hub });
    const left = async () => (await admin`select 1 from app.hub_tasks where id = ${task.id}`).length;
    await ok(a, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: 1 });
    const [job] = await admin`select payload, run_at - now() > interval '719 hours' as later from app.jobs where job_type = 'purge_hub_task' and payload ->> 'taskId' = ${task.id}`;
    expect(job).toEqual({ payload: { taskId: task.id, hubId: hub }, later: true });
    await purge();
    expect(await left()).toBe(1);
    await ok(a, "POST", `/hub-tasks/${task.id}/restore`);
    await purge();
    expect(await left()).toBe(1);
    await ok(a, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: 3 });
    expect((await admin`select 1 from app.jobs where job_type = 'purge_hub_task' and payload ->> 'taskId' = ${task.id}`)).toHaveLength(2);
    await age(task);
    // Quá hạn mà job chưa chạy: coi như đã mất.
    expect(await ok(a, "GET", `/hubs/${hub}/trash`)).toEqual([]);
    expect(await codeOf(a, "POST", `/hub-tasks/${task.id}/restore`)).toBe("NOT_FOUND");
    expect(await bumps([a, b, c], purge)).toEqual([1, 1, 0]);
    expect(await left()).toBe(0);
    await purge();
    const { items: [last] } = await withActor(b, (tx) => listActivity(tx, hub));
    expect(last).toMatchObject({ action: "task_deleted", resourceId: task.id, diff: { label: "Tạm" } });
  });

  it("Hub bị xóa hẳn thì task, Sprint và người làm mất theo", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(a, hub);
    const task = await newTask(a, hub, { sprintId: sprint.id, assignees: people(a, b) });
    await part(b, task, true);
    await leave(b, hub);
    await leave(a, hub);
    await admin`update app.hubs set purge_after = now() where id = ${hub}`;
    await JOBS.purge_hub({ hubId: hub });
    expect(await admin`select 1 from app.hubs where id = ${hub}`).toHaveLength(0);
    for (const table of ["hub_tasks", "sprints", "hub_assignments"]) {
      expect(await admin`select 1 from app.${admin(table)} where hub_id = ${hub}`).toHaveLength(0);
    }
    await JOBS.purge_hub_task({ taskId: task.id, hubId: hub }); // không còn gì: không làm gì
  });
});

describe("nhật ký và thông báo", () => {
  it("ghi giá trị cũ và mới, kèm tên lúc đó", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(a, hub, "S1");
    let task = await newTask(a, hub, { title: "Cũ", assignees: [{ userId: b, isPrimary: true }] });
    task = await edit(a, task, { title: "Mới", points: 2 });
    await move(b, task, { status: "in_progress", sprintId: sprint.id });
    await part(b, task, true);
    await start(a, sprint);
    await complete(a, sprint);
    await ok(a, "POST", `/sprints/${sprint.id}/reopen`);
    await ok(a, "PATCH", `/sprints/${sprint.id}`, { name: "S2" }, { version: 4 });
    await ok(a, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: 5 });
    await ok(a, "POST", `/hub-tasks/${task.id}/restore`);
    expect(await log(hub)).toEqual([
      { action: "sprint_created", diff: { label: "S1" } },
      { action: "task_created", diff: { label: "Cũ" } },
      { action: "task_assigned", diff: { label: "Cũ", added: ["Bình"], primary: { from: null, to: "Bình" } } },
      { action: "task_edited", diff: { label: "Mới", title: { from: "Cũ", to: "Mới" }, points: { from: null, to: 2 } } },
      { action: "task_moved", diff: { label: "Mới", status: { from: "todo", to: "in_progress" }, sprint: { from: null, to: "S1" } } },
      { action: "task_edited", diff: { label: "Mới", part: { from: false, to: true } } },
      { action: "sprint_started", diff: { label: "S1" } },
      { action: "sprint_completed", diff: { label: "S1", total: 1, done: 0, points: 2, donePoints: 0, movedTo: null } },
      { action: "sprint_reopened", diff: { label: "S1" } },
      { action: "sprint_edited", diff: { label: "S2", name: { from: "S1", to: "S2" } } },
      { action: "task_deleted", diff: { label: "Mới" } },
      { action: "task_restored", diff: { label: "Mới" } },
    ]);
  });

  it("báo khi được giao và khi việc mình đang làm đổi hạn; không báo cho người vừa bấm, người vừa được giao chỉ nhận một tin", async () => {
    const hub = await hubOf(a, b, c);
    let task = await newTask(a, hub, { title: "T", assignees: people(a, b) });
    expect(await notices(a, hub)).toEqual([]);
    expect(await notices(b, hub)).toEqual(["task_assigned T"]);
    task = await edit(b, task, { due: { date: "2027-01-10" }, assignees: people(a, b, c) });
    expect(await notices(a, hub)).toEqual(["task_due_changed T"]);
    expect(await notices(b, hub)).toEqual(["task_assigned T"]);
    expect(await notices(c, hub)).toEqual(["task_assigned T"]);
    task = await edit(a, task, { title: "T2" });
    task = await part(c, task, true);
    await edit(a, task, { due: null });
    expect(await notices(b, hub)).toEqual(["task_assigned T", "task_due_changed T2"]);
    expect(await notices(c, hub)).toEqual(["task_assigned T"]); // phần của Chi đã xong
    const { items: [last] } = await withActor(b, (tx) => listNotifications(tx));
    expect(last).toMatchObject({ kind: "task_due_changed", hubId: hub, data: { hubName: "Nhóm", taskId: task.id, title: "T2", personName: "An", dueAt: null } });
  });
});

describe("đồng bộ", () => {
  it("mỗi lệnh tăng sync_rev của mọi thành viên đúng một lần, và không cho ai khác", async () => {
    const hub = await hubOf(a, b, c);
    let task!: HubTaskDTO, sprint!: SprintDTO, spare!: SprintDTO;
    const once = async (run: () => Promise<unknown>) => expect(await bumps([a, b, c, d], run)).toEqual([1, 1, 1, 0]);
    await once(async () => { sprint = await newSprint(a, hub); });
    await once(async () => { spare = await newSprint(a, hub); });
    await once(async () => { task = await newTask(a, hub, { assignees: people(a, b) }); });
    await newTask(a, hub);
    await once(async () => { task = await edit(b, task, { title: "x", due: { date: "2027-01-10" }, assignees: people(a, c) }); });
    await once(() => move(a, task, { status: "review", sprintId: sprint.id, before: null }));
    await once(() => move(a, task, { sprintId: spare.id, before: null }));
    await once(() => part(a, task, true));
    await once(() => ok(a, "PATCH", `/sprints/${sprint.id}`, { goal: "x" }, { version: 1 }));
    await once(() => start(a, sprint));
    await once(() => complete(a, sprint));
    await once(() => ok(a, "POST", `/sprints/${sprint.id}/reopen`));
    await once(() => ok(a, "DELETE", `/sprints/${spare.id}`, undefined, { version: 1 }));
    task = await find(hub, task);
    await once(() => ok(a, "DELETE", `/hub-tasks/${task.id}`, undefined, { version: task.version }));
    await once(() => ok(a, "POST", `/hub-tasks/${task.id}/restore`));
    await once(() => leave(c, hub));
  });

  it("28 lệnh kéo, sửa, rời Hub, bỏ phiếu và ghi task riêng trộn nhau trên hai Hub chung thành viên: không deadlock, không mất task", async () => {
    const pair = [await hubOf(a, b, c, d), await hubOf(d, c, b, a)];
    const setup = await Promise.all(pair.map(async (hub) => {
      const { code } = await withCode(a, hub, await withActor(a, (tx) => createInvite(tx, hub, 7)));
      const sprint = await newSprint(a, hub);
      const tasks: HubTaskDTO[] = [];
      for (let i = 0; i < 5; i++) tasks.push(await newTask(a, hub, { title: `T${i}`, assignees: people(a, b, c, d) }));
      const vote = await withActor(a, (tx) => openVote(tx, hub, { action: "delete_hub" }));
      return { hub, code: code!, sprint, tasks, vote };
    }));
    const runs = Array.from({ length: 28 }, (_, i) => {
      const { hub, code, sprint, tasks, vote } = setup[i % 2], user = [a, b, c, d][i % 4], task = tasks[i % 5];
      switch (Math.floor(i / 2) % 7) {
        case 0: return () => call(user, "POST", `/hub-tasks/${task.id}/move`, { status: "in_progress", before: tasks[(i + 1) % 5].id });
        case 1: return () => call(user, "PATCH", `/hub-tasks/${task.id}`, { title: `S${i}`, due: { date: "2027-01-10" } }, { version: task.version });
        case 2: return () => leave(d, hub).then(() => ({ status: 200 }), (error) => ({ status: error.status }));
        case 3: return () => call(user, "POST", `/hub-tasks/${task.id}/move`, { sprintId: sprint.id, before: null });
        // Phiếu khóa hub → vote → user_state; task riêng chỉ khóa user_state của chính người đó.
        case 4: return () => withActor(user, (tx) => castBallot(tx, vote.id, "no")).then(() => ({ status: 200 }), (error) => ({ status: error.status }));
        case 5: return () => withActor(user, (tx) => createTask(tx, { title: `Riêng ${i}` })).then(() => ({ status: 200 }));
        default: return () => withActor(d, (tx) => joinHub(tx, code)).then(() => ({ status: 200 }));
      }
    });
    // 404: Dũng vừa rời; 409: bản cũ; 403: phần của Dũng vừa bị gỡ. Lỗi khác, như deadlock, là 500 hoặc ném ra.
    const answers = await Promise.all(runs.map((run) => run()));
    for (const { status } of answers) expect([200, 403, 404, 409]).toContain(status);
    for (const { hub, tasks } of setup) {
      const { tasks: after } = await work(a, hub);
      expect(after.map(({ id }) => id).sort()).toEqual(tasks.map(({ id }) => id).sort());
      const ranks = await admin`select distinct rank from app.hub_tasks where hub_id = ${hub}`;
      expect(ranks).toHaveLength(5);
    }
  }, 30_000);
});
