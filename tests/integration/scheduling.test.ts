import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import * as exception from "@/app/api/v1/availability/exceptions/[id]/route";
import * as exceptions from "@/app/api/v1/availability/exceptions/route";
import * as availability from "@/app/api/v1/availability/route";
import * as effort from "@/app/api/v1/hub-tasks/[id]/effort/route";
import * as hubTask from "@/app/api/v1/hub-tasks/[id]/route";
import * as activity from "@/app/api/v1/hubs/[id]/activity/route";
import * as work from "@/app/api/v1/hubs/[id]/work/route";
import * as me from "@/app/api/v1/me/route";
import * as apply from "@/app/api/v1/schedule-plans/[id]/apply/route";
import * as reject from "@/app/api/v1/schedule-plans/[id]/reject/route";
import * as plan from "@/app/api/v1/schedule-plans/[id]/route";
import * as undo from "@/app/api/v1/schedule-plans/[id]/undo/route";
import * as plans from "@/app/api/v1/schedule-plans/route";
import * as warnings from "@/app/api/v1/schedule-warnings/route";
import * as block from "@/app/api/v1/time-blocks/[id]/route";
import * as blocks from "@/app/api/v1/time-blocks/route";
import { createEvent } from "@/modules/calendar/event-service";
import { createBlock } from "@/modules/calendar/service";
import { addDependency } from "@/modules/hub-tasks/deps";
import { createHubTask, deleteHubTask, setPart, updateHubTask } from "@/modules/hub-tasks/service";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import type { AvailabilityDTO, PlanDTO, UndoDTO } from "@/modules/scheduling/dto";
import type { Violation } from "@/modules/scheduling/validate";
import { createTask, deleteTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
/** `rules`: bật lên để giả một lịch phạm luật. `seen`: các phiên mà mỗi lần kiểm nhận được. */
const broken = vi.hoisted(() => ({ rules: [] as string[], seen: [] as string[][] }));
vi.mock("@/modules/scheduling/validate", async (original) => {
  const real = await original<typeof import("@/modules/scheduling/validate")>();
  const validate: typeof real.validate = (...args) => {
    broken.seen.push(args[1].map(({ itemId, startAt }) => `${itemId} ${startAt}`));
    return broken.rules.length ? broken.rules.map((rule) => ({ rule, blockId: null, itemId: null }) as Violation) : real.validate(...args);
  };
  return { ...real, validate };
});
afterEach(() => { broken.rules = []; vi.restoreAllMocks(); });
afterAll(cleanup);

const { call, ok } = caller(actor, {
  "/availability": availability, "/availability/exceptions": exceptions, "/availability/exceptions/:id": exception, "/hub-tasks/:id/effort": effort,
  "/hub-tasks/:id": hubTask, "/hubs/:id/activity": activity, "/hubs/:id/work": work, "/me": me,
  "/schedule-plans": plans, "/schedule-plans/:id": plan, "/schedule-plans/:id/apply": apply, "/schedule-plans/:id/reject": reject,
  "/schedule-plans/:id/undo": undo, "/schedule-warnings": warnings, "/time-blocks": blocks, "/time-blocks/:id": block,
});
const STALE = failure(409, "STALE_PLAN"), NOT_LATEST = failure(409, "PLAN_NOT_LATEST");

const ZONE = "Asia/Ho_Chi_Minh";
/** Ngày cách hôm nay `n` ngày. Test xếp vào các ngày sau, nên không phụ thuộc lúc chạy. */
const day = (n: number) => addDays(localParts(Date.now(), ZONE).date, n);
const at = (n: number, time: string) => ({ date: day(n), time });
const iso = (n: number, time: string) => new Date(`${day(n)}T${time}:00+07:00`).toISOString();
const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);

const ALL_WEEK = (localStart: string, localEnd: string) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart, localEnd, kind: "available" }));
const LIMITS = { dailyCapMin: 600, minSessionMin: 30, maxSessionMin: 120, breakMin: 0 };
/** Rảnh 08:00–12:00 mọi ngày. */
async function person(start = "08:00", end = "12:00", limits = LIMITS) {
  const [user] = await createProfiles(["An"]);
  await ok(user, "PATCH", "/availability", { rules: ALL_WEEK(start, end), limits }, { version: 1 });
  return user;
}
const taskOf = (user: string, title: string, estimatedMin?: number, more: object = {}) => as(user, (tx) => createTask(tx, { title, estimatedMin, ...more }));
const session = (user: string, taskId: string, n: number, start: string, end: string) =>
  as(user, (tx) => createBlock(tx, { taskId, start: at(n, start), end: at(n, end) }));
const range = (from: number, to: number) => ({ trigger: "optimize_range", from: day(from), to: day(to) });
const propose = (user: string, body: object): Promise<PlanDTO> => ok(user, "POST", "/schedule-plans", body);
const act = (user: string, id: string, name: string, body?: object, key?: string) => call(user, "POST", `/schedule-plans/${id}/${name}`, body, { key });
const applied = async (user: string, id: string, body: object = {}) => {
  const answer = await act(user, id, "apply", body);
  expect(answer).toMatchObject({ status: 200 });
  return answer.data;
};
const undone = async (user: string, id: string): Promise<UndoDTO> => {
  const answer = await act(user, id, "undo");
  expect(answer).toMatchObject({ status: 200 });
  return answer.data;
};
type Row = { id: string; item: string; start: string; end: string; origin: string; plan: string | null; version: number };
const calendar = async (user: string): Promise<Row[]> =>
  (await admin`
    select id, coalesce(task_id, hub_task_id) as item, start_at, end_at, origin, plan_id as plan, version::int from app.time_blocks
    where user_id = ${user} and deleted_at is null and placement = 'placed' order by start_at`)
    .map(({ start_at, end_at, ...row }) => ({ ...row, start: start_at.toISOString(), end: end_at.toISOString() }) as Row);
const times = async (user: string) => (await calendar(user)).map(({ item, start, end }) => [item, start, end]);

async function hubOf(first: string, ...others: string[]) {
  const [id, invite] = await as(first, async (tx) => {
    const hub = await createHub(tx, { name: "Nhóm", color: "hub" });
    return [hub.id, await createInvite(tx, hub.id, 7)] as const;
  });
  const { code } = await withCode(first, id, invite);
  for (const other of others) await as(other, (tx) => joinHub(tx, code!));
  return id;
}
const share = (user: string, hub: string, title: string, people: string[], more: object = {}) =>
  as(user, (tx) => createHubTask(tx, hub, { title, assignees: people.map((userId, i) => ({ userId, isPrimary: i === 0 })), ...more }));

describe("giờ rảnh và giới hạn", () => {
  it("chưa đặt thì dùng giờ tạm và nói rõ; đặt rồi thì thay cả danh sách; danh sách rỗng quay về giờ tạm", async () => {
    const [user] = await createProfiles(["An"]);
    const first: AvailabilityDTO = await ok(user, "GET", "/availability");
    expect(first).toMatchObject({ usesDefault: true, version: 1, exceptions: [], limits: { dailyCapMin: 480, weekendCapMin: 600, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 } });
    expect(first.rules).toHaveLength(21);

    const rules = [
      { weekday: 6, localStart: "22:00", localEnd: "01:30", kind: "available" },
      { weekday: 1, localStart: "08:00", localEnd: "10:00", kind: "available" },
      { weekday: 1, localStart: "09:00", localEnd: "11:00", kind: "available" },
      { weekday: 1, localStart: "09:30", localEnd: "09:45", kind: "break" },
    ];
    const saved = await measured(user, true, () => ok(user, "PATCH", "/availability", { rules }, { version: 1 }));
    expect(saved).toMatchObject({ usesDefault: false, version: 2, limits: first.limits });
    expect(saved.rules).toEqual([
      { weekday: 0, localStart: "00:00", localEnd: "01:30", kind: "available" },
      { weekday: 1, localStart: "08:00", localEnd: "11:00", kind: "available" },
      { weekday: 1, localStart: "09:30", localEnd: "09:45", kind: "break" },
      { weekday: 6, localStart: "22:00", localEnd: "24:00", kind: "available" },
    ]);
    // Đổi giới hạn không đụng tới giờ rảnh, và đổi Cài đặt khác không làm mất giới hạn.
    await measured(user, true, () => ok(user, "PATCH", "/availability", { limits: LIMITS }, { version: 2 }));
    await ok(user, "PATCH", "/me", { displayName: "Bình" }, { version: 3 });
    expect(await ok(user, "GET", "/availability")).toMatchObject({ rules: saved.rules, limits: LIMITS, version: 4 });
    expect(await call(user, "PATCH", "/availability", { rules: [] }, { version: 3 })).toMatchObject(CONFLICT);
    expect(await ok(user, "PATCH", "/availability", { rules: [] }, { version: 4 })).toEqual({ ...first, limits: LIMITS, version: 5 });
  });

  it("từ chối đầu vào sai", async () => {
    const [user] = await createProfiles(["An"]);
    const save = (body: object) => call(user, "PATCH", "/availability", body, { version: 1 });
    expect(await save({})).toMatchObject(invalidAt("_"));
    expect(await save({ rules: [{ weekday: 1, localStart: "12:00", localEnd: "13:00", kind: "break" }] })).toMatchObject(invalidAt("rules"));
    expect(await save({ rules: [{ weekday: 1, localStart: "12:00", localEnd: "12:00", kind: "available" }] })).toMatchObject(invalidAt("rules.0.localEnd"));
    expect(await save({ limits: { ...LIMITS, maxSessionMin: 20 } })).toMatchObject(invalidAt("limits.maxSessionMin"));
    expect(await save({ limits: { ...LIMITS, minSessionMin: 60, dailyCapMin: 30 } })).toMatchObject(invalidAt("limits.dailyCapMin"));
    expect(await call(user, "POST", "/availability/exceptions", { kind: "busy", date: day(1), start: "08:00" })).toMatchObject(invalidAt("end"));
  });

  it("ngoại lệ rơi vào giờ bị bỏ qua của ngày đổi giờ mùa là lỗi ở ô giờ, không phải lỗi 500", async () => {
    const [user] = await createProfiles(["An"]);
    await admin`update app.profiles set timezone = 'America/New_York' where id = ${user}`;
    const add = (start: string, end: string) => call(user, "POST", "/availability/exceptions", { kind: "busy", date: "2027-03-14", start, end });
    expect(await add("02:30", "03:00")).toMatchObject(invalidAt("end"));
    expect(await add("02:30", "03:30")).toMatchObject(invalidAt("end"));
    expect(await add("01:30", "03:00")).toMatchObject({ status: 200, data: { exceptions: [{ startAt: "2027-03-14T06:30:00.000Z", endAt: "2027-03-14T07:00:00.000Z" }] } });
  });

  it("ngoại lệ đã qua thì bị từ chối; cái đã hết thì được dọn khi ghi", async () => {
    const [user] = await createProfiles(["An"]);
    const add = (n: number, more: object = {}) => call(user, "POST", "/availability/exceptions", { kind: "busy", date: day(n), ...more });
    expect(await add(-1)).toMatchObject(invalidAt("date"));
    expect(await add(-2, { start: "22:00", end: "01:00" })).toMatchObject(invalidAt("date"));
    // Hôm nay vẫn còn phần sau bây giờ.
    expect(await add(0)).toMatchObject({ status: 200 });
    const stored = async () => (await admin`select 1 from app.availability_exceptions where user_id = ${user}`).length;
    const end = () => admin`update app.availability_exceptions set start_at = now() - interval '2 hours', end_at = now() - interval '1 hour' where user_id = ${user}`;
    await end();
    expect((await add(3)).data.exceptions).toHaveLength(1);
    expect(await stored()).toBe(1);
    await end();
    await ok(user, "PATCH", "/availability", { limits: LIMITS }, { version: 1 });
    expect(await stored()).toBe(0);
  });

  it("ngoại lệ: một khoảng, cả ngày, qua nửa đêm; xóa được; người khác không đụng tới được", async () => {
    const [user, other] = await createProfiles(["An", "Bình"]);
    const add = (body: object) => measured(user, true, () => ok(user, "POST", "/availability/exceptions", body));
    await add({ kind: "busy", date: day(2), start: "08:00", end: "09:00" });
    await add({ kind: "break", date: day(3) });
    const { exceptions: all } = await add({ kind: "available", date: day(4), start: "23:00", end: "01:00" });
    expect(all).toMatchObject([
      { kind: "busy", startAt: iso(2, "08:00"), endAt: iso(2, "09:00") },
      { kind: "break", startAt: iso(3, "00:00"), endAt: iso(4, "00:00") },
      { kind: "available", startAt: iso(4, "23:00"), endAt: iso(5, "01:00") },
    ]);
    expect(await call(other, "DELETE", `/availability/exceptions/${all[0].id}`)).toMatchObject(NOT_FOUND);
    const left = await measured(user, true, () => ok(user, "DELETE", `/availability/exceptions/${all[0].id}`));
    expect(left.exceptions).toEqual(all.slice(1));
  });
});

describe("phần của tôi trong task nhóm", () => {
  it("số phút là của riêng từng người: thành viên khác không đọc hay đoán ra được ở bất kỳ câu trả lời nào", async () => {
    const [an, binh, chi] = await createProfiles(["An", "Bình", "Chi"]);
    const hub = await hubOf(an, binh, chi);
    const task = await share(an, hub, "Làm slide", [an, binh], { estimatedMin: 125 });
    expect(await ok(an, "GET", `/hub-tasks/${task.id}/effort`)).toEqual({ hubTaskId: task.id, remainingMin: null, suggestedMin: 63 });
    const [before, detail] = [await revisions(binh), await call(binh, "GET", `/hub-tasks/${task.id}`)];
    await measured(an, true, () => ok(an, "PUT", `/hub-tasks/${task.id}/effort`, { remainingMin: 4321 }));
    expect(await ok(an, "GET", `/hub-tasks/${task.id}/effort`)).toMatchObject({ remainingMin: 4321 });

    expect(await revisions(binh)).toEqual(before);
    expect(await ok(binh, "GET", `/hub-tasks/${task.id}/effort`)).toMatchObject({ remainingMin: null });
    expect(await call(binh, "GET", `/hub-tasks/${task.id}`)).toEqual(detail);
    for (const path of [`/hubs/${hub}/activity`, `/hubs/${hub}/work`]) expect(JSON.stringify(await ok(binh, "GET", path))).not.toContain("4321");
    expect(await call(chi, "GET", `/hub-tasks/${task.id}/effort`)).toMatchObject(NOT_FOUND);
    expect(await call(chi, "PUT", `/hub-tasks/${task.id}/effort`, { remainingMin: 5 })).toMatchObject(NOT_FOUND);
    // Ngay cả hàm của Hub cũng không đọc được số phút.
    const [{ can }] = await admin`select has_column_privilege('app_hub', 'app.hub_effort', 'remaining_min', 'select') as can`;
    expect(can).toBe(false);
    expect(await as(binh, (tx) => tx`select 1 from app.hub_effort`)).toHaveLength(0);

    await ok(an, "PUT", `/hub-tasks/${task.id}/effort`, { remainingMin: null });
    expect(await ok(an, "GET", `/hub-tasks/${task.id}/effort`)).toMatchObject({ remainingMin: null });
    await as(an, (tx) => setPart(tx, task.id, true));
    expect(await call(an, "PUT", `/hub-tasks/${task.id}/effort`, { remainingMin: 5 })).toMatchObject(failure(409, "TASK_COMPLETED"));
  });

  it("thôi được giao, task bị xóa, hay rời nhóm thì số phút mất theo; của người khác còn nguyên", async () => {
    const [an, binh] = await createProfiles(["An", "Bình"]);
    const hub = await hubOf(an, binh);
    const [one, two, three] = [await share(an, hub, "Một", [an, binh]), await share(an, hub, "Hai", [an, binh]), await share(an, hub, "Ba", [an, binh])];
    for (const user of [an, binh]) for (const { id } of [one, two, three]) await ok(user, "PUT", `/hub-tasks/${id}/effort`, { remainingMin: 60 });
    const left = async (user: string) => (await admin`select hub_task_id as id from app.hub_effort where user_id = ${user}`).map(({ id }) => id).sort();
    const ids = (...tasks: { id: string }[]) => tasks.map(({ id }) => id).sort();

    await as(an, (tx) => updateHubTask(tx, one.id, one.version, { assignees: [{ userId: an, isPrimary: true }] }));
    expect([await left(an), await left(binh)]).toEqual([ids(one, two, three), ids(two, three)]);
    await as(an, (tx) => deleteHubTask(tx, two.id, two.version));
    expect([await left(an), await left(binh)]).toEqual([ids(one, three), ids(three)]);
    await as(binh, (tx) => leaveHub(tx, hub));
    expect([await left(an), await left(binh)]).toEqual([ids(one, three), []]);
  });
});

describe("tạo đề xuất", () => {
  it("chưa đổi phiên nào; nêu tên việc, lý do chưa xếp và gợi ý", async () => {
    const [an, binh] = [await person(), await person()];
    const hub = await hubOf(an, binh);
    const own = await taskOf(an, "Bài tập", 60);
    const unknown = await taskOf(an, "Chưa ước lượng");
    const mine = await share(an, hub, "Phần tôi", [an]);
    await ok(an, "PUT", `/hub-tasks/${mine.id}/effort`, { remainingMin: 90 });
    const silent = await share(an, hub, "Chưa nhập phút", [an, binh], { estimatedMin: 100 });
    const theirs = await share(an, hub, "Việc của Bình", [binh]);
    const waiting = await share(an, hub, "Chờ Bình", [an]);
    // Cả hai cùng làm: phần của Bình chưa xong thì An xếp phần mình cũng chưa đủ.
    const both = await share(an, hub, "Làm chung", [an, binh]);
    const waitsBoth = await share(an, hub, "Chờ việc chung", [an]);
    await as(an, (tx) => addDependency(tx, waiting.id, theirs.id));
    await as(an, (tx) => addDependency(tx, waitsBoth.id, both.id));
    for (const { id } of [waiting, both, waitsBoth]) await ok(an, "PUT", `/hub-tasks/${id}/effort`, { remainingMin: 30 });

    const made = await measured(an, false, () => propose(an, range(1, 2)));
    expect(made).toMatchObject({
      trigger: "optimize_range", state: "proposed", stale: false, usesDefaultHours: false, options: [], choice: null,
      window: { startAt: iso(1, "00:00"), endAt: iso(3, "00:00") },
    });
    const changes = made.groups.flatMap((group) => group.changes);
    expect(changes.map(({ kind }) => kind)).toEqual(["create", "create", "create"]);
    expect(changes.map(({ itemId }) => itemId).sort()).toEqual([own.id, mine.id, both.id].sort());
    expect(made.unscheduled.map(({ itemId, reason, blockedBy }) => [made.items[itemId].title, reason, blockedBy.map((id) => made.items[id].title)]).sort()).toEqual([
      ["Chưa nhập phút", "NEEDS_ESTIMATE", []], ["Chưa ước lượng", "NEEDS_ESTIMATE", []],
      ["Chờ Bình", "BLOCKED_BY_DEPENDENCY", ["Việc của Bình"]], ["Chờ việc chung", "BLOCKED_BY_DEPENDENCY", ["Làm chung"]],
    ].sort());
    expect(made.items[silent.id]).toMatchObject({ kind: "hub_task", hub: { id: hub, name: "Nhóm" }, remainingMin: null, suggestedMin: 50 });
    expect(made.items[unknown.id]).toMatchObject({ kind: "task", hub: null });
    expect(await ok(an, "GET", `/schedule-plans/${made.id}`)).toEqual(made);
    expect(await calendar(an)).toEqual([]);
    expect(await call(binh, "GET", `/schedule-plans/${made.id}`)).toMatchObject(NOT_FOUND);

    const part = await propose(an, { trigger: "balance_hub_workload", hubId: hub });
    expect(part.groups.flatMap((group) => group.changes).map(({ itemId }) => itemId).sort()).toEqual([mine.id, both.id].sort());
    // Rời nhóm rồi thì đề xuất cũ không còn cho thấy tên việc của nhóm.
    await as(an, (tx) => leaveHub(tx, hub));
    const later: PlanDTO = await ok(an, "GET", `/schedule-plans/${made.id}`);
    expect(Object.keys(later.items).sort()).toEqual([own.id, unknown.id].sort());
  });

  it("gửi lại cùng khóa sau khi rời nhóm: cùng đề xuất, nhưng không còn tên task nhóm, và tên đó không được lưu lại", async () => {
    const [an, binh] = [await person(), await person()];
    const hub = await hubOf(an, binh), task = await share(an, hub, "Tên bí mật", [an]);
    await ok(an, "PUT", `/hub-tasks/${task.id}/effort`, { remainingMin: 60 });
    const key = randomUUID();
    const first = await call(an, "POST", "/schedule-plans", range(1, 1), { key });
    expect(first.data.items[task.id]).toMatchObject({ title: "Tên bí mật" });
    const [{ saved }] = await admin`select response_ref as saved from app.idempotency_keys where user_id = ${an} and op_id = ${key}`;
    expect(saved).toEqual({ data: { id: first.data.id } });
    await as(an, (tx) => leaveHub(tx, hub));
    const again = await call(an, "POST", "/schedule-plans", range(1, 1), { key });
    expect(again).toMatchObject({ status: 200, data: { id: first.data.id, stale: true, items: {} } });
    expect(JSON.stringify(again)).not.toContain("Tên bí mật");
    expect(await admin`select 1 from app.schedule_plans where user_id = ${an}`).toHaveLength(1);
  });

  it("từ chối khoảng đã qua, quá xa, quá dài, và việc hay nhóm không phải của mình", async () => {
    const [an, binh] = await createProfiles(["An", "Bình"]);
    const make = (body: object) => call(an, "POST", "/schedule-plans", body);
    expect(await make(range(-9, -3))).toMatchObject(invalidAt("to"));
    expect(await make(range(390, 396))).toMatchObject(invalidAt("to"));
    expect(await make(range(0, 40))).toMatchObject(invalidAt("to"));
    const [hub, foreign, finished] = [await hubOf(binh), await taskOf(binh, "Của Bình", 60), await taskOf(an, "Đã xong", 60)];
    expect(await make({ trigger: "balance_hub_workload", hubId: hub })).toMatchObject(invalidAt("hubId"));
    expect(await make({ trigger: "prioritize_task", taskId: foreign.id, target: "today" })).toMatchObject(invalidAt("taskId"));
    expect(await make({ trigger: "prioritize_task", hubTaskId: foreign.id, target: "today" })).toMatchObject(invalidAt("hubTaskId"));
    await admin`update app.tasks set status = 'completed', completed_at = now() where id = ${finished.id}`;
    expect(await make({ trigger: "prioritize_task", taskId: finished.id, target: "today" })).toMatchObject(failure(409, "TASK_COMPLETED"));
    for (const trigger of ["optimize_today", "balance_overdue"]) expect(await make({ trigger })).toMatchObject({ status: 200 });
  });

  it("lịch phạm luật là lỗi 500 có trong nhật ký, và không được lưu", async () => {
    const user = await person();
    await taskOf(user, "Bài tập", 60);
    const good = await propose(user, range(1, 1));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    broken.rules = ["OVERLAP", "PAST"];
    expect(await call(user, "POST", "/schedule-plans", range(1, 1))).toMatchObject(failure(500, "INTERNAL"));
    expect(await act(user, good.id, "apply", {})).toMatchObject(failure(500, "INTERNAL"));
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain("optimize_range:OVERLAP,PAST");
    expect(logged).not.toContain("Bài tập");
    expect([await calendar(user), (await admin`select 1 from app.schedule_plans where user_id = ${user}`).length]).toEqual([[], 1]);
  });

  it("chỉ giữ 5 đề xuất chưa dùng và 30 lần áp dụng", async () => {
    const user = await person();
    const { id } = await propose(user, range(1, 1));
    await admin`
      insert into app.schedule_plans (user_id, trigger, params, base_plan_rev, input_hash, window_start, window_end, algorithm_ver, result, state, choice, applied_at, applied_rev)
      select user_id, trigger, params, base_plan_rev, input_hash, window_start, window_end, algorithm_ver, result, 'applied', '{}', now(), n
      from app.schedule_plans, generate_series(1, 33) n where id = ${id}`;
    for (let i = 0; i < 6; i++) await propose(user, range(1, 1));
    const [{ open, done, oldest }] = await admin`
      select count(*) filter (where state = 'proposed')::int as open, count(*) filter (where state = 'applied')::int as done, min(applied_rev)::int as oldest
      from app.schedule_plans where user_id = ${user}`;
    expect([open, done, oldest]).toEqual([5, 30, 4]);
    expect(await ok(user, "GET", "/schedule-plans")).toHaveLength(30);
  });
});

describe("áp dụng", () => {
  it("ghi phiên của task cá nhân và task nhóm, tăng plan_rev một lần; gửi lại cùng khóa thì chỉ áp dụng một lần", async () => {
    const user = await person();
    const hub = await hubOf(user);
    const [own, shared] = [await taskOf(user, "Bài tập", 60), await share(user, hub, "Phần tôi", [user])];
    await ok(user, "PUT", `/hub-tasks/${shared.id}/effort`, { remainingMin: 60 });
    const { id } = await propose(user, range(1, 1));
    const key = randomUUID();
    const first = await measured(user, true, () => act(user, id, "apply", {}, key));
    expect(first).toMatchObject({ status: 200, data: { id, state: "applied", changes: 2 } });
    const saved = await calendar(user);
    expect(saved).toMatchObject([{ start: iso(1, "08:00"), end: iso(1, "09:00") }, { start: iso(1, "09:00"), end: iso(1, "10:00") }]);
    expect(saved.map(({ item }) => item).sort()).toEqual([own.id, shared.id].sort());
    for (const row of saved) expect(row).toMatchObject({ origin: "schedule", plan: id, version: 1 });

    const before = await revisions(user);
    expect(await act(user, id, "apply", {}, key)).toEqual(first);
    expect(await act(user, id, "apply", {})).toMatchObject(STALE);
    expect([await revisions(user), await calendar(user)]).toEqual([before, saved]);
    expect(await ok(user, "GET", `/schedule-plans/${id}`)).toMatchObject({ state: "applied", stale: true, choice: { option: null } });
    expect(await ok(user, "GET", "/schedule-plans")).toMatchObject([{ id, trigger: "optimize_range", state: "applied", changes: 2, undoneAt: null, undoable: true }]);

    // Người dùng tự dời thì phiên đó trở thành phiên họ chọn; khóa thì không.
    const [a, b] = saved;
    await ok(user, "PATCH", `/time-blocks/${a.id}`, { start: at(1, "20:00"), end: at(1, "21:00") }, { version: 1 });
    await ok(user, "PATCH", `/time-blocks/${b.id}`, { locked: true }, { version: 1 });
    expect((await calendar(user)).map(({ id: one, origin }) => [one, origin])).toEqual([[b.id, "schedule"], [a.id, "manual"]]);
  });

  it("hai thiết bị cùng bấm, cùng đề xuất hay hai đề xuất: một thành công, một STALE_PLAN", async () => {
    for (const same of [true, false]) {
      const user = await person();
      const task = await taskOf(user, "Bài tập", 60);
      const [one, two] = [await propose(user, range(1, 1)), await propose(user, range(1, 1))];
      const answers = await queued(
        (tx) => tx`select 1 from app.user_state where user_id = ${user} for update`,
        [() => act(user, one.id, "apply", {}), () => act(user, same ? one.id : two.id, "apply", {})]);
      expect(answers).toMatchObject([{ status: 200 }, STALE]);
      expect(await times(user)).toEqual([[task.id, iso(1, "08:00"), iso(1, "09:00")]]);
    }
  });

  it("cùng khóa gửi hai lần đồng thời thì cả hai nhận cùng một kết quả, và chỉ một phiên được tạo", async () => {
    const user = await person();
    await taskOf(user, "Bài tập", 60);
    const { id } = await propose(user, range(1, 1)), key = randomUUID();
    const [first, second] = await Promise.all([act(user, id, "apply", {}, key), act(user, id, "apply", {}, key)]);
    expect(first).toMatchObject({ status: 200 });
    expect(second).toEqual(first);
    expect(await calendar(user)).toHaveLength(1);
  });

  it("chỉ áp dụng nhóm đã chọn", async () => {
    const user = await person();
    await taskOf(user, "Một", 60);
    await taskOf(user, "Hai", 60);
    const made = await propose(user, range(1, 1));
    expect(made.groups).toHaveLength(2);
    const [, second] = made.groups;
    expect(await act(user, made.id, "apply", { groupIds: ["g99"] })).toMatchObject(invalidAt("groupIds"));
    expect(await act(user, made.id, "apply", { groupIds: [] })).toMatchObject(invalidAt("groupIds"));
    expect(await act(user, made.id, "apply", { option: "split" })).toMatchObject(invalidAt("option"));
    broken.seen = [];
    expect(await applied(user, made.id, { groupIds: [second.id] })).toMatchObject({ changes: 1 });
    // Phép kiểm cuối nhận đúng phần đã chọn, không phải cả đề xuất.
    expect(broken.seen).toEqual([[`${second.changes[0].itemId} ${second.changes[0].after!.startAt}`]]);
    expect(await times(user)).toEqual([[second.changes[0].itemId, second.changes[0].after!.startAt, second.changes[0].after!.endAt]]);
    expect(await ok(user, "GET", `/schedule-plans/${made.id}`)).toMatchObject({ choice: { option: null, groupIds: [second.id] } });
  });

  it("lịch, quá hạn, dữ liệu đổi ngầm hoặc phiên đã bắt đầu: đều là STALE_PLAN và không ghi gì", async () => {
    const user = await person();
    const task = await taskOf(user, "Bài tập", 60);
    const refused = async (id: string) => {
      const before = [await revisions(user), await calendar(user)];
      expect(await act(user, id, "apply", {})).toMatchObject(STALE);
      expect([await revisions(user), await calendar(user)]).toEqual(before);
    };
    const byRev = await propose(user, range(1, 1));
    await ok(user, "POST", "/availability/exceptions", { kind: "busy", date: day(1), start: "08:00", end: "09:00" });
    expect(await ok(user, "GET", `/schedule-plans/${byRev.id}`)).toMatchObject({ stale: true });
    await refused(byRev.id);

    const old = await propose(user, range(1, 1));
    await admin`update app.schedule_plans set expires_at = now() - interval '1 minute' where id = ${old.id}`;
    expect(await ok(user, "GET", `/schedule-plans/${old.id}`)).toMatchObject({ stale: true });
    await refused(old.id);

    const silent = await propose(user, range(1, 1));
    await admin`update app.tasks set remaining_min = 45 where id = ${task.id}`;
    await refused(silent.id);

    const begun = await propose(user, range(1, 1));
    const start = begun.groups[0].changes[0].after!.startAt;
    await admin`update app.schedule_plans set result = replace(result::text, ${start}, '2024-01-01T00:00:00.000Z')::jsonb where id = ${begun.id}`;
    expect(await ok(user, "GET", `/schedule-plans/${begun.id}`)).toMatchObject({ stale: true });
    await refused(begun.id);

    const older = await propose(user, range(1, 1));
    await admin`update app.schedule_plans set algorithm_ver = '0' where id = ${older.id}`;
    expect(await ok(user, "GET", `/schedule-plans/${older.id}`)).toMatchObject({ stale: true });
    await refused(older.id);

    // Đổi tên task không ảnh hưởng tới lịch.
    const fine = await propose(user, range(1, 1));
    await admin`update app.tasks set title = 'Tên mới' where id = ${task.id}`;
    await applied(user, fine.id);
  });

  it("một phiên đã bắt đầu chỉ chặn nhóm của nó: GET nói rõ nhóm nào, các nhóm khác vẫn áp dụng được", async () => {
    const user = await person();
    await taskOf(user, "Một", 60);
    await taskOf(user, "Hai", 60);
    const made = await propose(user, range(1, 1));
    expect(made.groups.map(({ stale }) => stale)).toEqual([false, false]);
    const [begun, later] = made.groups;
    await admin`update app.schedule_plans set result = jsonb_set(result, '{groups,0,changes,0,after,startAt}', '"2024-01-01T00:00:00.000Z"') where id = ${made.id}`;
    const seen: PlanDTO = await ok(user, "GET", `/schedule-plans/${made.id}`);
    expect([seen.stale, seen.groups.map(({ id, stale }) => [id, stale])]).toEqual([false, [[begun.id, true], [later.id, false]]]);
    expect(await act(user, made.id, "apply", {})).toMatchObject(STALE);
    expect(await act(user, made.id, "apply", { groupIds: [begun.id] })).toMatchObject(STALE);
    expect(await applied(user, made.id, { groupIds: [later.id] })).toMatchObject({ changes: 1 });
  });

  it("bỏ qua: không áp dụng được nữa; đã áp dụng thì không bỏ qua được", async () => {
    const user = await person();
    await taskOf(user, "Bài tập", 60);
    const [one, two] = [await propose(user, range(1, 1)), await propose(user, range(1, 1))];
    const { data } = await measured(user, false, () => act(user, one.id, "reject"));
    expect(data).toEqual({ id: one.id, state: "rejected" });
    expect(await act(user, one.id, "apply", {})).toMatchObject(STALE);
    await applied(user, two.id);
    expect(await act(user, two.id, "reject")).toMatchObject(failure(409, "INVALID_TRANSITION"));
    expect(await ok(user, "GET", "/schedule-plans")).toHaveLength(1);
  });
});

describe("phương án và hoàn tác", () => {
  /** Ngày mai chỉ rảnh 08:00–10:00, đã có việc ưu tiên thấp chiếm hết; việc gấp cần đúng 2 giờ. */
  async function crowded() {
    const user = await person("08:00", "10:00");
    const [low, urgent] = [await taskOf(user, "Đọc thêm", 120, { priority: "low" }), await taskOf(user, "Gấp", 120, { priority: "high" })];
    const old = await session(user, low.id, 1, "08:00", "10:00");
    return { user, low, urgent, old, made: await propose(user, { trigger: "prioritize_task", taskId: urgent.id, target: "tomorrow" }) };
  }

  it("dời việc ưu tiên thấp hơn: phải chọn phương án; hai phiên đổi chỗ trong một lần; hoàn tác trả lại y như cũ", async () => {
    const { user, low, urgent, old, made } = await crowded();
    expect([made.groups, made.options.map(({ kind }) => kind)]).toEqual([[], expect.arrayContaining(["defer_lower_priority", "extend_availability", "accept_shortfall"])]);
    expect(await act(user, made.id, "apply", {})).toMatchObject(invalidAt("option"));
    await applied(user, made.id, { option: "defer_lower_priority" });
    expect(await times(user)).toEqual([[urgent.id, iso(1, "08:00"), iso(1, "10:00")], [low.id, iso(2, "08:00"), iso(2, "10:00")]]);
    expect((await calendar(user))[1]).toMatchObject({ id: old.id, origin: "schedule", plan: made.id, version: 2 });

    const result = (await measured(user, true, () => act(user, made.id, "undo"))).data;
    expect(result).toEqual({ id: made.id, state: "undone", undone: 2, kept: [] });
    expect(await calendar(user)).toMatchObject([{ id: old.id, start: iso(1, "08:00"), end: iso(1, "10:00"), origin: "manual", plan: null, version: 3 }]);
    expect(await act(user, made.id, "undo")).toMatchObject(NOT_LATEST);
    expect(await ok(user, "GET", "/schedule-plans")).toMatchObject([{ id: made.id, state: "undone", undoable: false, undoneAt: expect.any(String) }]);
  });

  it("thêm giờ rảnh: giờ đó được thêm cùng lúc, và mất đi khi hoàn tác", async () => {
    const { user, urgent, made } = await crowded();
    await applied(user, made.id, { option: "extend_availability" });
    const { exceptions: added }: AvailabilityDTO = await ok(user, "GET", "/availability");
    expect(added).toMatchObject([{ kind: "available" }]);
    expect((await calendar(user)).filter(({ item }) => item === urgent.id)).not.toHaveLength(0);
    await undone(user, made.id);
    expect(await ok(user, "GET", "/availability")).toMatchObject({ exceptions: [] });
  });

  it("thêm giờ rảnh mà chỉ chọn một phần: chỉ thêm phần giờ mà phiên được chọn dùng", async () => {
    const user = await person("08:00", "10:00", { ...LIMITS, maxSessionMin: 60 });
    const [low, urgent] = [await taskOf(user, "Đọc thêm", 120, { priority: "low" }), await taskOf(user, "Gấp", 120, { priority: "high" })];
    await session(user, low.id, 1, "08:00", "10:00");
    const made = await propose(user, { trigger: "prioritize_task", taskId: urgent.id, target: "tomorrow" });
    const option = made.options.find(({ kind }) => kind === "extend_availability")!;
    expect(option.groups).toHaveLength(2);
    const { id, changes: [{ after }] } = option.groups[1];
    await applied(user, made.id, { option: "extend_availability", groupIds: [id] });
    const { exceptions: added }: AvailabilityDTO = await ok(user, "GET", "/availability");
    expect(added).toMatchObject([{ kind: "available", startAt: after!.startAt, endAt: after!.endAt }]);
    await undone(user, made.id);
    expect(await ok(user, "GET", "/availability")).toMatchObject({ exceptions: [] });
  });

  it("áp dụng và hoàn tác cùng lúc với rời nhóm: không kẹt khóa, không để sót phiên hay số phút của nhóm", async () => {
    const setUp = async () => {
      const [an, binh] = [await person(), await person()];
      const hub = await hubOf(an, binh);
      const [own, shared] = [await taskOf(an, "Bài tập", 60), await share(an, hub, "Phần tôi", [an])];
      await ok(an, "PUT", `/hub-tasks/${shared.id}/effort`, { remainingMin: 60 });
      return { an, own, plan: await propose(an, range(1, 1)), leave: () => as(an, (tx) => leaveHub(tx, hub)).then(() => null) };
    };
    type Case = Awaited<ReturnType<typeof setUp>>;
    const race = ({ an }: Case, ...runs: (() => Promise<unknown>)[]) => queued((tx) => tx`select 1 from app.user_state where user_id = ${an} for update`, runs);
    const left = async ({ an }: Case) => [(await calendar(an)).map(({ item }) => item), (await admin`select 1 from app.hub_effort where user_id = ${an}`).length];

    const one = await setUp();
    expect((await race(one, () => act(one.an, one.plan.id, "apply", {}), one.leave))[0]).toMatchObject({ status: 200 });
    expect(await left(one)).toEqual([[one.own.id], 0]);
    // Phiên của nhóm đã bị xóa theo nhóm, nên hoàn tác chỉ còn phần của task cá nhân.
    expect(await undone(one.an, one.plan.id)).toMatchObject({ undone: 1, kept: [{ reason: "TASK_GONE" }] });
    expect(await left(one)).toEqual([[], 0]);

    const two = await setUp();
    expect((await race(two, two.leave, () => act(two.an, two.plan.id, "apply", {})))[1]).toMatchObject(STALE);
    expect(await left(two)).toEqual([[], 0]);

    const three = await setUp();
    await applied(three.an, three.plan.id);
    expect((await race(three, () => act(three.an, three.plan.id, "undo"), three.leave))[0]).toMatchObject({ status: 200, data: { undone: 2, kept: [] } });
    expect(await left(three)).toEqual([[], 0]);

    const four = await setUp();
    await applied(four.an, four.plan.id);
    expect((await race(four, four.leave, () => act(four.an, four.plan.id, "undo")))[1]).toMatchObject({ status: 200, data: { undone: 1, kept: [{ reason: "TASK_GONE" }] } });
    expect(await left(four)).toEqual([[], 0]);
  });

  it("phiên đã sửa, đã bắt đầu, chỗ cũ đã bị chiếm, task đã xóa: đứng yên và nêu lý do; phần còn lại vẫn trả về", async () => {
    const user = await person("08:00", "12:00", { ...LIMITS, dailyCapMin: 60 });
    // Mỗi phiên trùng giờ một buổi họp, nên cả năm phiên đều phải dời.
    const names = ["sửa", "bắt đầu", "bị chiếm", "bị xóa", "trả về"];
    const tasks: { id: string }[] = [];
    for (const [i, name] of names.entries()) {
      // Hạn khác nhau, để thứ tự xếp không theo mã ngẫu nhiên.
      const task = await taskOf(user, name, 60, { due: { date: day(i + 10) } });
      tasks.push(task);
      await session(user, task.id, i + 1, "08:00", "09:00");
      await as(user, (tx) => createEvent(tx, { title: "Họp", kind: "other", start: at(i + 1, "08:00"), end: at(i + 1, "09:00") }));
    }
    const before = await calendar(user);
    const made = await propose(user, range(1, 5));
    expect(made.groups.flatMap(({ changes }) => changes).map(({ kind }) => kind)).toEqual(Array(5).fill("move"));
    await applied(user, made.id);
    const moved = await calendar(user);
    const [edited, started, , , back] = tasks.map(({ id }) => moved.find(({ item }) => item === id)!);
    // Các buổi họp biến mất, rồi giữa chỗ cũ của phiên thứ ba có một phiên mới. Lúc xếp chỗ đó còn buổi họp, nên không phiên nào được dời tới đấy.
    await admin`update app.calendar_events set deleted_at = now() where owner_id = ${user}`;
    await ok(user, "PATCH", `/time-blocks/${edited.id}`, { start: at(8, "15:00"), end: at(8, "16:00") }, { version: edited.version });
    await admin`update app.time_blocks set start_at = now() - interval '10 minutes', end_at = now() + interval '50 minutes' where id = ${started.id}`;
    await admin`
      update app.plan_applications set after = jsonb_build_object('startAt', now() - interval '10 minutes', 'endAt', now() + interval '50 minutes')
      where block_id = ${started.id}`;
    const intruder = await taskOf(user, "Chen vào", 60);
    await session(user, intruder.id, 3, "08:15", "08:45");
    await as(user, async (tx) => deleteTask(tx, tasks[3].id, (await tx`select version from app.tasks where id = ${tasks[3].id}`)[0].version));

    const result = await undone(user, made.id);
    expect(result).toMatchObject({ state: "undone", undone: 1 });
    expect(Object.fromEntries(result.kept.map(({ title, reason }) => [title, reason]))).toEqual({
      "sửa": "CHANGED", "bắt đầu": "STARTED", "bị chiếm": "TAKEN", "bị xóa": "TASK_GONE",
    });
    const now = await calendar(user);
    expect(now.find(({ id }) => id === back.id)).toMatchObject({ start: before[4].start, end: before[4].end, origin: "manual", plan: null });
    expect(now.find(({ id }) => id === edited.id)).toMatchObject({ start: iso(8, "15:00") });
  });

  it("chỗ cũ có lịch cố định mới thì giữ nguyên; phiên phải ở lại có thể chặn phiên khác; không trả về được gì thì vẫn là đã áp dụng", async () => {
    const { user, low, made } = await crowded();
    await applied(user, made.id, { option: "defer_lower_priority" });
    const [first] = await calendar(user);
    await ok(user, "PATCH", `/time-blocks/${first.id}`, { locked: true }, { version: first.version });
    const saved = await calendar(user);
    const result = await undone(user, made.id);
    // Phiên mới của việc gấp đã khóa nên ở lại, và nó đang chiếm chỗ cũ của việc kia.
    expect(result).toMatchObject({ state: "applied", undone: 0 });
    expect(Object.fromEntries(result.kept.map(({ title, reason }) => [title, reason]))).toEqual({ "Gấp": "CHANGED", "Đọc thêm": "TAKEN" });
    expect(await calendar(user)).toEqual(saved);
    expect(await ok(user, "GET", "/schedule-plans")).toMatchObject([{ state: "applied", undoable: true }]);

    const other = await crowded();
    await applied(other.user, other.made.id, { option: "defer_lower_priority" });
    await as(other.user, (tx) => createEvent(tx, { title: "Lịch mới", kind: "other", start: at(1, "09:00"), end: at(1, "09:30") }));
    expect(await undone(other.user, other.made.id)).toMatchObject({ undone: 1, kept: [{ itemId: other.low.id, title: "Đọc thêm", reason: "TAKEN" }] });
    expect(low.id).not.toBe(other.low.id);
  });

  it("phiên bị đề xuất bỏ thì hiện lại; chỉ hoàn tác được lần gần nhất; người khác không hoàn tác được", async () => {
    const [user, stranger] = [await person(), await person()];
    const task = await taskOf(user, "Còn ít", 60);
    await session(user, task.id, 1, "08:00", "09:00");
    const extra = await session(user, task.id, 1, "10:00", "11:00");
    const first = await propose(user, range(1, 1));
    expect(first.groups.flatMap(({ changes }) => changes)).toMatchObject([{ kind: "remove", blockId: extra.id }]);
    await applied(user, first.id);
    expect(await calendar(user)).toHaveLength(1);
    expect(await act(stranger, first.id, "undo")).toMatchObject(NOT_FOUND);
    await undone(user, first.id);
    expect(await calendar(user)).toMatchObject([{ version: 1 }, { id: extra.id, start: iso(1, "10:00"), end: iso(1, "11:00"), version: 3 }]);

    const second = await propose(user, range(1, 1));
    await applied(user, second.id);
    await taskOf(user, "Thêm", 60);
    const third = await propose(user, range(2, 2));
    expect(await act(user, third.id, "undo")).toMatchObject(NOT_LATEST);
    await applied(user, third.id);
    expect(await act(user, second.id, "undo")).toMatchObject(NOT_LATEST);
    await undone(user, third.id);
    // Không lùi tiếp về các lần trước nữa.
    expect(await act(user, second.id, "undo")).toMatchObject(NOT_LATEST);
  });
});

describe("cảnh báo", () => {
  it("trùng giờ, ngày quá giới hạn, việc có nguy cơ trễ; đọc không ghi gì", async () => {
    const user = await person("08:00", "09:00", { ...LIMITS, dailyCapMin: 60 });
    const [busy, risky] = [await taskOf(user, "Nhiều giờ", 120), await taskOf(user, "Sắp trễ", 600, { due: { date: day(2) } })];
    const own = await session(user, busy.id, 1, "18:00", "20:00");
    await as(user, (tx) => createEvent(tx, { title: "Họp", kind: "other", start: at(1, "19:00"), end: at(1, "21:00") }));
    const before = await revisions(user);
    const seen = await ok(user, "GET", "/schedule-warnings");
    expect(seen).toMatchObject({
      usesDefaultHours: false,
      clashes: [{ blockId: own.id, itemId: busy.id, with: "fixed", blockId2: null, startAt: iso(1, "19:00"), endAt: iso(1, "20:00") }],
      overloadedDays: [{ date: day(1), minutes: 120, capMin: 60 }],
      atRisk: [{ itemId: risky.id, missingMin: expect.any(Number) }],
    });
    expect([seen.items[busy.id].title, seen.items[risky.id].title]).toEqual(["Nhiều giờ", "Sắp trễ"]);
    expect(await revisions(user)).toEqual(before);
  });
});
