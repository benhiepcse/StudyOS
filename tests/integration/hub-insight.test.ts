import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as depsRoute from "@/app/api/v1/hub-tasks/[id]/deps/route";
import * as taskRoute from "@/app/api/v1/hub-tasks/[id]/route";
import * as insightRoute from "@/app/api/v1/hubs/[id]/insight/route";
import * as workRoute from "@/app/api/v1/hubs/[id]/work/route";
import * as retroRoute from "@/app/api/v1/sprints/[id]/retro/route";
import { JOBS } from "@/jobs";
import type { HubTaskDTO, InsightDTO, SprintDTO, WorkDTO } from "@/modules/hub-tasks/domain";
import {
  completeSprint, createHubTask, createSprint, deleteHubTask, deleteSprint, moveHubTask, reopenSprint, restoreHubTask, setPart, startSprint,
  updateHubTask, updateSprint,
} from "@/modules/hub-tasks/service";
import { createHub, leaveHub, listActivity } from "@/modules/hubs/service";
import { activityText } from "@/modules/hubs/text";
import { type Tx, withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, CONFLICT, failure, invalidAt, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, {
  "/hub-tasks/:id": taskRoute, "/hub-tasks/:id/deps": depsRoute, "/hubs/:id/work": workRoute, "/hubs/:id/insight": insightRoute,
  "/sprints/:id/retro": retroRoute,
});

let [a, b, c, d]: string[] = [];
beforeAll(async () => {
  [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
});
afterAll(cleanup);

type Id = { id: string };
const day = (n: number) => addDays(localParts(Date.now(), "Asia/Ho_Chi_Minh").date, n);
async function hubOf(first: string, ...others: string[]): Promise<string> {
  const { id } = await withActor(first, (tx) => createHub(tx, { name: "Nhóm", color: "hub" }));
  await admin`insert into app.hub_members (hub_id, user_id) select ${id}, unnest(${others}::uuid[])`;
  return id;
}
const people = (...users: string[]) => users.map((userId) => ({ userId }));
const newTask = (user: string, hub: string, title = "Task", fields: object = {}) => withActor(user, (tx) => createHubTask(tx, hub, { title, ...fields }));
const newSprint = (hub: string, name = "S", startOn = day(0), endOn = day(4)) => withActor(a, (tx) => createSprint(tx, hub, { name, startOn, endOn }));
const move = (user: string, task: Id, body: object) => withActor(user, (tx) => moveHubTask(tx, task.id, body));
const start = (sprint: Id) => withActor(a, (tx) => startSprint(tx, sprint.id));
const complete = (sprint: Id, to: string | null = null) => withActor(a, (tx) => completeSprint(tx, sprint.id, to));
const remove = (task: Id, version: number) => withActor(a, (tx) => deleteHubTask(tx, task.id, version));
const restore = (task: Id) => withActor(a, (tx) => restoreHubTask(tx, task.id));
const wait = (user: string, task: Id, on: Id) => call(user, "POST", `/hub-tasks/${task.id}/deps`, { waitsFor: on.id });
const unwait = (user: string, task: Id, on: Id) => call(user, "DELETE", `/hub-tasks/${task.id}/deps`, { waitsFor: on.id });
const read = (task: Id): Promise<HubTaskDTO> => ok(a, "GET", `/hub-tasks/${task.id}`);
const insight = (user: string, hub: string, sprint?: Id): Promise<InsightDTO> => ok(user, "GET", `/hubs/${hub}/insight${sprint ? `?sprintId=${sprint.id}` : ""}`);
const scope = async (sprint: Id) => (await admin`
  select change, points, (select title from app.hub_tasks where id = task_id) as title from app.sprint_scope_log where sprint_id = ${sprint.id} order by id`)
  .map(({ change, points, title }) => `${change} ${title} ${points ?? "-"}`);

/** sync_rev của An, Bình và Dũng (người ngoài) tăng bao nhiêu. */
async function bumps(run: () => Promise<unknown>): Promise<number[]> {
  const revs = async () => new Map((await admin`
    select user_id, sync_rev::int as rev from app.user_state where user_id = any(${[a, b, d]}::uuid[])`).map(({ user_id, rev }) => [user_id, rev]));
  const before = await revs();
  await run();
  const after = await revs();
  return [a, b, d].map((user) => after.get(user) - before.get(user));
}
const denied = (run: (tx: Tx) => Promise<unknown>) => expect(withActor(a, run)).rejects.toMatchObject({ code: "42501" });

describe("phụ thuộc", () => {
  it("đặt, bỏ; mọi thành viên thấy như nhau; không đổi gì thì không báo cho ai; không tăng phiên bản của task", async () => {
    const hub = await hubOf(a, b);
    const [A, B] = [await newTask(a, hub, "A"), await newTask(a, hub, "B")];
    expect(B).toMatchObject({ waitsFor: [], openDeps: 0 });
    expect(await bumps(async () => expect(await wait(b, B, A)).toMatchObject({ status: 200, data: { id: B.id, waitsFor: [A.id], openDeps: 1, version: 1 } }))).toEqual([1, 1, 0]);
    expect(await bumps(async () => expect((await wait(a, B, A)).status).toBe(200))).toEqual([0, 0, 0]);
    const work: WorkDTO = await ok(b, "GET", `/hubs/${hub}/work`);
    expect(work.tasks.map(({ waitsFor, openDeps }) => [waitsFor, openDeps])).toEqual([[[], 0], [[A.id], 1]]);
    // Chỉ cảnh báo: B vẫn sang Đang làm được khi A chưa xong.
    expect(await move(a, B, { status: "in_progress" })).toMatchObject({ status: "in_progress", openDeps: 1 });
    await move(a, A, { status: "done" });
    expect(await read(B)).toMatchObject({ waitsFor: [A.id], openDeps: 0 });
    expect(await bumps(async () => expect(await unwait(b, B, A)).toMatchObject({ status: 200, data: { waitsFor: [], openDeps: 0 } }))).toEqual([1, 1, 0]);
    expect(await unwait(b, B, A)).toMatchObject(NOT_FOUND);
    const { items } = await withActor(b, (tx) => listActivity(tx, hub));
    expect(items.map((row) => activityText(row, a).text).filter((text) => text.includes("chờ"))).toEqual([
      "Bình đã bỏ việc task “B” phải chờ “A”.", "Bình đã đặt task “B” chờ “A”."]);
  });

  it("chặn vòng tròn, kể cả vòng dài và chính nó; hình thoi thì được", async () => {
    const hub = await hubOf(a);
    const [A, B, C, D] = [await newTask(a, hub), await newTask(a, hub), await newTask(a, hub), await newTask(a, hub)];
    const loop = failure(409, "DEPENDENCY_LOOP");
    expect(await wait(a, A, A)).toMatchObject(loop);
    for (const [task, on] of [[B, A], [C, A], [D, B], [D, C]]) expect((await wait(a, task, on)).status).toBe(200);
    for (const [task, on] of [[A, B], [A, D], [B, D]]) expect(await wait(a, task, on)).toMatchObject(loop);
    expect((await read(A)).waitsFor).toEqual([]);
  });

  it("hai người cùng lúc đặt A chờ B và B chờ A: chỉ một lệnh được nhận", async () => {
    const hub = await hubOf(a, b);
    const [A, B] = [await newTask(a, hub), await newTask(a, hub)];
    const answers = await queued((tx) => tx`select 1 from app.hubs where id = ${hub} for update`, [() => wait(a, A, B), () => wait(b, B, A)]);
    expect(answers.map(({ status, error }) => error?.code ?? status)).toEqual([200, "DEPENDENCY_LOOP"]);
  });

  it("task bị chờ vào thùng rác thì không chặn, không cảnh báo; khôi phục thì có lại, và vẫn không tạo được vòng", async () => {
    const hub = await hubOf(a);
    const [A, B, C] = [await newTask(a, hub), await newTask(a, hub), await newTask(a, hub)];
    await wait(a, B, A);
    await wait(a, C, B);
    await remove(B, 1);
    expect(await read(C)).toMatchObject({ waitsFor: [], openDeps: 0 });
    expect(await wait(a, A, C)).toMatchObject(failure(409, "DEPENDENCY_LOOP"));
    await restore(B);
    expect(await read(C)).toMatchObject({ waitsFor: [B.id], openDeps: 1 });
    expect((await read(B)).waitsFor).toEqual([A.id]);
    await remove(B, 3);
    await admin`update app.hub_tasks set deleted_at = now() - interval '721 hours' where id = ${B.id}`;
    await JOBS.purge_hub_task({ taskId: B.id, hubId: hub });
    expect(await admin`select 1 from app.hub_task_deps where hub_id = ${hub}`).toHaveLength(0);
    expect((await wait(a, A, C)).status).toBe(200);
  });

  it("tối đa 20; task của Hub khác, trong thùng rác hay không tồn tại nhận cùng một câu", async () => {
    const [hub, other] = [await hubOf(a), await hubOf(a)];
    const [task, alien, gone] = [await newTask(a, hub), await newTask(a, other), await newTask(a, hub)];
    await remove(gone, 1);
    const [one, two, three] = [await wait(a, task, alien), await wait(a, task, gone), await wait(a, task, { id: randomUUID() })];
    expect(one).toMatchObject(invalidAt("waitsFor"));
    expect([two, three].map(({ error }) => error.details)).toEqual([one.error.details, one.error.details]);
    await admin`insert into app.hub_tasks (hub_id, title, rank) select ${hub}, 'T' || n, n from generate_series(1, 19) n`;
    await admin`insert into app.hub_task_deps (task_id, waits_for, hub_id) select ${task.id}, id, hub_id from app.hub_tasks where hub_id = ${hub} and title ~ '^T[0-9]'`;
    const [last, extra] = [await newTask(a, hub), await newTask(a, hub)];
    expect((await wait(a, task, last)).data.waitsFor).toHaveLength(20);
    expect(await wait(a, task, extra)).toMatchObject(failure(409, "LIST_LIMIT"));
    // Task trong thùng rác không hiện ra nên không chiếm chỗ.
    await remove(last, (await read(last)).version);
    expect((await wait(a, task, extra)).data.waitsFor).toHaveLength(20);
  });

  it("người ngoài và người đã rời nhận 404; app_runtime không ghi thẳng được", async () => {
    const hub = await hubOf(a, b);
    const [A, B] = [await newTask(a, hub), await newTask(a, hub)];
    await wait(a, B, A);
    await withActor(b, (tx) => leaveHub(tx, hub));
    for (const user of [b, d]) {
      expect(await wait(user, A, B)).toMatchObject(NOT_FOUND);
      expect(await unwait(user, B, A)).toMatchObject(NOT_FOUND);
      for (const table of ["hub_task_deps", "sprint_scope_log"]) expect(await withActor(user, (tx) => tx`select 1 from app.${tx(table)} where hub_id = ${hub}`)).toHaveLength(0);
    }
    await denied((tx) => tx`insert into app.hub_task_deps (task_id, waits_for, hub_id) values (${A.id}, ${B.id}, ${hub})`);
    await denied((tx) => tx`delete from app.hub_task_deps`);
    await denied((tx) => tx`delete from app.sprint_scope_log`);
    await denied((tx) => tx`insert into app.sprint_scope_log (sprint_id, hub_id, task_id, change) values (${hub}, ${hub}, ${hub}, 'done')`);
  });
});

describe("nhật ký phạm vi của Sprint", () => {
  it("mọi lệnh đổi thứ Sprint đang giữ đều ghi, trong cùng lệnh; lệnh khác không ghi gì", async () => {
    const hub = await hubOf(a, b);
    const [one, two] = [await newSprint(hub, "Một"), await newSprint(hub, "Hai")];
    let A = await newTask(a, hub, "A", { sprintId: one.id, points: 3 }); // tạo
    const B = await newTask(a, hub, "B");
    await move(a, B, { sprintId: one.id }); // đưa vào
    await move(a, B, { status: "in_progress" }); // không ghi
    A = await withActor(a, (tx) => updateHubTask(tx, A.id, 1, { points: 5 })); // đổi điểm
    A = await withActor(a, (tx) => updateHubTask(tx, A.id, 2, { priority: "high" })); // không ghi
    await move(a, A, { before: null }); // không ghi
    A = await move(a, A, { status: "done" });
    await remove(A, A.version);
    A = await restore(A); // việc đã xong trở lại vẫn là đã xong
    A = await move(a, A, { status: "review" });
    await start(one); // không ghi
    A = await move(a, A, { status: "done" });
    await complete(one, two.id); // B sang Sprint Hai
    await withActor(a, (tx) => reopenSprint(tx, one.id)); // không ghi
    await move(a, B, { sprintId: one.id, status: "done" });
    expect(await scope(one)).toEqual([
      "added A 3", "added B -", "removed A 3", "added A 5", "done A 5", "removed A 5", "added A 5", "done A 5", "reopened A 5", "done A 5",
      "removed B -", "added B -", "done B -"]);
    expect(await scope(two)).toEqual(["added B -", "removed B -"]);
  });

  it("lệnh thất bại không để lại dòng nào; xóa Sprint thì nhật ký của nó mất theo; xóa hẳn task thì lịch sử còn", async () => {
    const hub = await hubOf(a, b);
    const [one, two] = [await newSprint(hub), await newSprint(hub)];
    const task = await newTask(a, hub, "A", { sprintId: one.id, assignees: people(b) });
    await expect(move(a, task, { sprintId: two.id, status: "done" })).rejects.toMatchObject({ code: "NOT_ASSIGNEE" });
    expect([await scope(one), await scope(two)]).toEqual([["added A -"], []]);
    await withActor(a, (tx) => deleteSprint(tx, one.id, 1));
    expect(await scope(one)).toEqual([]);
    await move(a, task, { sprintId: two.id });
    await remove(task, 3);
    await admin`update app.hub_tasks set deleted_at = now() - interval '721 hours' where id = ${task.id}`;
    await JOBS.purge_hub_task({ taskId: task.id, hubId: hub });
    expect(await scope(two)).toEqual(["added null -", "removed null -"]);
  });
});

/** Dời mọi thứ đã xảy ra trong Sprint về trước `days` ngày, như thể chúng xảy ra lúc đó. */
const ago = async (sprint: Id, days: number) => {
  await admin`update app.sprint_scope_log set at = at - ${days}::int * interval '24 hours' where sprint_id = ${sprint.id}`;
  await admin`update app.sprints set created_at = created_at - ${days}::int * interval '24 hours', started_at = started_at - ${days}::int * interval '24 hours'
    where id = ${sprint.id}`;
};
const numbers = ({ sprint }: InsightDTO) => sprint!.burndown!.map(({ actual }) => actual && [actual.total, actual.remaining, actual.points?.total ?? null, actual.points?.remaining ?? null, actual.added, actual.removed]);

describe("burndown", () => {
  it("đếm từ nhật ký theo ngày; ngày sau hôm nay không có số; ai xem cũng như nhau", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(hub, "S", day(-2), day(1));
    const [A, B] = [await newTask(a, hub, "A", { sprintId: sprint.id, points: 3 }), await newTask(a, hub, "B", { sprintId: sprint.id, points: 5 })];
    await start(sprint);
    await ago(sprint, 1); // hai ngày trước: 2 task, 8 điểm
    await move(a, A, { status: "done" });
    await newTask(b, hub, "C", { sprintId: sprint.id });
    await ago(sprint, 1); // hôm qua: xong A, thêm C
    await move(a, B, { sprintId: null }); // hôm nay: rút B
    const seen = await insight(a, hub);
    expect(numbers(seen)).toEqual([[2, 2, 8, 8, 0, 0], [3, 2, 8, 5, 1, 0], [2, 1, 3, 0, 0, 1], null]);
    expect(seen.sprint!.burndown!.map(({ date, ideal }) => [date, ideal])).toEqual([
      [day(-2), { tasks: 1.5, points: 6 }], [day(-1), { tasks: 1, points: 4 }], [day(0), { tasks: 0.5, points: 2 }], [day(1), { tasks: 0, points: 0 }]]);
    expect(await insight(b, hub, sprint)).toEqual(seen);
  });

  it("kết thúc: giữ số ngay trước khi việc dở được chuyển đi, và không đổi nữa; mở lại: việc đã chuyển đi là đã rút", async () => {
    const hub = await hubOf(a);
    const sprint = await newSprint(hub, "S", day(-1), day(1));
    const A = await newTask(a, hub, "A", { sprintId: sprint.id });
    await newTask(a, hub, "B", { sprintId: sprint.id });
    await move(a, A, { status: "done" });
    await start(sprint);
    await ago(sprint, 1);
    const closed = [[2, 1, null, null, 0, 0], [2, 1, null, null, 0, 0], null];
    expect(numbers(await insight(a, hub))).toEqual(closed);
    await complete(sprint);
    expect(numbers(await insight(a, hub))).toEqual(closed);
    await remove(A, (await read(A)).version);
    expect(numbers(await insight(a, hub))).toEqual(closed);
    await restore(A);
    await withActor(a, (tx) => reopenSprint(tx, sprint.id));
    expect(numbers(await insight(a, hub))).toEqual([[2, 1, null, null, 0, 0], [1, 0, null, null, 0, 1], null]);
  });

  it("lệnh chờ khóa trong lúc Sprint kết thúc: số lúc kết thúc vẫn gồm mọi lệnh đã xong trước nó", async () => {
    const hub = await hubOf(a, b);
    const sprint = await newSprint(hub);
    const task = await newTask(a, hub, "A", { sprintId: sprint.id });
    await start(sprint);
    // Lệnh kết thúc bắt đầu trước khi lệnh kéo được ghi, nhưng chạy sau nó.
    await queued<unknown>((tx) => tx`select 1 from app.hubs where id = ${hub} for update`, [() => move(b, task, { status: "done" }), () => complete(sprint)]);
    const seen = await insight(a, hub);
    expect(numbers(seen)[0]).toEqual([1, 0, null, null, 0, 0]);
    expect(seen.sprint!.info.summary).toMatchObject({ total: 1, done: 1 });
  });

  it("ngày tính theo múi giờ của người xem", async () => {
    const hub = await hubOf(a, c);
    const sprint = await newSprint(hub, "S", "2026-01-05", "2026-01-06");
    await newTask(a, hub, "A", { sprintId: sprint.id });
    await start(sprint);
    // 20:00 UTC ngày 5 là 03:00 ngày 6 ở Việt Nam, và là 15:00 ngày 5 ở New York.
    await admin`update app.sprints set created_at = '2026-01-01', started_at = '2026-01-01' where id = ${sprint.id}`;
    await admin`update app.sprint_scope_log set at = '2026-01-05 20:00:00+00' where sprint_id = ${sprint.id}`;
    await admin`update app.profiles set timezone = 'America/New_York' where id = ${c}`;
    const totals = async (user: string) => (await insight(user, hub)).sprint!.burndown!.slice(0, 2).map(({ actual }) => actual!.total);
    expect([await totals(a), await totals(c)]).toEqual([[0, 1], [1, 1]]);
  });

  it("chọn Sprint: đang chạy, không có thì vừa kết thúc, không có nữa thì null; chưa bắt đầu thì chưa có burndown; Sprint lạ là 404", async () => {
    const [hub, other] = [await hubOf(a, b), await hubOf(a)];
    const [one, two, alien] = [await newSprint(hub, "Một"), await newSprint(hub, "Hai"), await newSprint(other)];
    expect((await insight(a, hub)).sprint).toBeNull();
    expect((await insight(a, hub, two)).sprint).toMatchObject({ info: { id: two.id }, burndown: null });
    await start(one);
    expect((await insight(a, hub)).sprint!.info.id).toBe(one.id);
    await complete(one);
    expect((await insight(a, hub)).sprint!.info.id).toBe(one.id);
    for (const id of [alien.id, randomUUID()]) expect(await call(a, "GET", `/hubs/${hub}/insight?sprintId=${id}`)).toMatchObject(NOT_FOUND);
    expect(await call(a, "GET", `/hubs/${hub}/insight?sprintId=x`)).toMatchObject(invalidAt("sprintId"));
    expect(await call(d, "GET", `/hubs/${hub}/insight?sprintId=${one.id}`)).toMatchObject(NOT_FOUND);
    expect(await call(d, "GET", `/hubs/${hub}/insight`)).toMatchObject(NOT_FOUND);
  });
});

describe("đúng hạn, khối lượng, so sánh", () => {
  it("đúng hạn chỉ tính task có hạn; xong đúng lúc đến hạn là đúng hạn; việc quá hạn chưa xong nằm riêng", async () => {
    const hub = await hubOf(a);
    const sprint = await newSprint(hub);
    expect((await insight(a, hub)).onTime).toEqual({ done: 0, onTime: 0, rate: null, overdue: 0 });
    const make = async (title: string, due: number | null, finish: boolean, inSprint = false) => {
      const task = await newTask(a, hub, title, { sprintId: inSprint ? sprint.id : null, ...(due !== null && { due: { date: day(due), time: "08:00" } }) });
      if (finish) await move(a, task, { status: "done" });
      return task;
    };
    const exact = await make("đúng lúc", 1, true, true);
    await admin`update app.hub_tasks set completed_at = due_at where id = ${exact.id}`;
    const late = await make("trễ", 1, true, true);
    await admin`update app.hub_tasks set completed_at = due_at + interval '1 millisecond' where id = ${late.id}`;
    await make("sớm", 2, true);
    await make("không hạn", null, true, true);
    await make("quá hạn", -1, false);
    await make("còn hạn", 3, false, true);
    await remove(await make("đã xóa", 2, true), 2);
    const seen = await insight(a, hub, sprint);
    expect(seen.onTime).toEqual({ done: 3, onTime: 2, rate: 2 / 3, overdue: 1 });
    expect(seen.sprint!.onTime).toEqual({ done: 2, onTime: 1, rate: 0.5, overdue: 0 });
  });

  it("khối lượng: số task và giờ ước lượng của phần chưa xong; chưa ai ước lượng thì null chứ không phải 0", async () => {
    const hub = await hubOf(a, b, c);
    const sprint = await newSprint(hub);
    const shared = await newTask(a, hub, "chung", { estimatedMin: 90, assignees: people(a, b), sprintId: sprint.id });
    await newTask(a, hub, "của An", { estimatedMin: 30, assignees: people(a) });
    await newTask(a, hub, "chưa ước lượng", { assignees: people(a) });
    await newTask(a, hub, "của Chi", { assignees: people(c), sprintId: sprint.id });
    await withActor(b, (tx) => setPart(tx, shared.id, true));
    const by = (list: InsightDTO["load"]) => Object.fromEntries(list.map(({ userId, ...rest }) => [userId, rest]));
    const seen = await insight(b, hub, sprint);
    expect(by(seen.load)).toEqual({
      [a]: { assigned: 3, done: 0, estimatedMin: 120, unestimated: 1 }, // 90 + 30
      [b]: { assigned: 1, done: 1, estimatedMin: 0, unestimated: 0 }, // xong hết: thật sự còn 0
      [c]: { assigned: 1, done: 0, estimatedMin: null, unestimated: 1 },
    });
    expect(by(seen.sprint!.load)).toEqual({
      [a]: { assigned: 1, done: 0, estimatedMin: 90, unestimated: 0 },
      [b]: { assigned: 1, done: 1, estimatedMin: 0, unestimated: 0 },
      [c]: { assigned: 1, done: 0, estimatedMin: null, unestimated: 1 },
    });
  });

  it("các Sprint đã xong, cũ trước, lấy đúng số đã chốt; không ai nhập điểm thì điểm là null", async () => {
    const hub = await hubOf(a);
    const [one, two] = [await newSprint(hub, "Một"), await newSprint(hub, "Hai")];
    const A = await newTask(a, hub, "A", { sprintId: one.id });
    await newTask(a, hub, "B", { sprintId: one.id });
    await move(a, A, { status: "done" });
    await start(one);
    expect((await insight(a, hub)).completed).toEqual([]);
    await complete(one, two.id);
    await move(a, await newTask(a, hub, "C", { sprintId: two.id, points: 5 }), { status: "done" });
    await start(two);
    await complete(two);
    expect((await insight(a, hub)).completed).toEqual([
      { id: one.id, name: "Một", startOn: day(0), endOn: day(4), completedAt: expect.any(String), total: 2, done: 1, points: null },
      { id: two.id, name: "Hai", startOn: day(0), endOn: day(4), completedAt: expect.any(String), total: 2, done: 1, points: { total: 5, done: 5 } },
    ]);
  });
});

describe("nhìn lại Sprint", () => {
  const save = (user: string, sprint: Id, version: number, body: object) => call(user, "PUT", `/sprints/${sprint.id}/retro`, body, { version });
  const text = { good: " Chia việc sớm ", bad: "", next: "Họp ngắn hơn" };

  it("chỉ ghi khi Sprint đã xong, đúng phiên bản; mở lại thì vẫn đọc được nhưng không sửa được", async () => {
    const hub = await hubOf(a, b);
    let sprint: SprintDTO = await newSprint(hub, "S1");
    expect(sprint.retro).toBeNull();
    expect(await save(a, sprint, 1, text)).toMatchObject(failure(409, "INVALID_TRANSITION"));
    await start(sprint);
    expect(await save(a, sprint, 2, text)).toMatchObject(failure(409, "INVALID_TRANSITION"));
    await complete(sprint);
    expect(await save(b, sprint, 2, text)).toMatchObject(CONFLICT);
    expect(await bumps(async () => { sprint = (await save(b, sprint, 3, text)).data; })).toEqual([1, 1, 0]);
    expect(sprint).toMatchObject({ version: 4, retro: { good: "Chia việc sớm", bad: null, next: "Họp ngắn hơn" } });
    expect(await bumps(() => save(a, sprint, 4, text))).toEqual([0, 0, 0]);
    // Sửa tên Sprint không đụng tới phần nhìn lại.
    expect(await withActor(a, (tx) => updateSprint(tx, sprint.id, 4, { name: "S2" }))).toMatchObject({ retro: sprint.retro, version: 5 });
    await withActor(a, (tx) => reopenSprint(tx, sprint.id));
    expect(await save(a, sprint, 6, { ...text, bad: "x" })).toMatchObject(failure(409, "INVALID_TRANSITION"));
    expect((await ok(b, "GET", `/hubs/${hub}/work`)).sprints[0].retro).toEqual(sprint.retro);
    await complete(sprint);
    expect((await save(a, sprint, 7, { good: "", bad: null, next: " " })).data).toMatchObject({ retro: null, version: 8 });
    const rows = await admin`select diff from app.activity_logs where hub_id = ${hub} and action = 'sprint_retro' order by id`;
    expect(rows.map(({ diff }) => diff)).toEqual([{ label: "S1" }, { label: "S2" }]); // không chứa nội dung
  });

  it("mỗi ô tối đa 2000 chữ, phải gửi đủ ba ô; người ngoài nhận 404", async () => {
    const hub = await hubOf(a);
    const sprint = await newSprint(hub);
    await start(sprint);
    await complete(sprint);
    for (const box of ["good", "bad", "next"]) expect(await save(a, sprint, 3, { ...text, [box]: "đ".repeat(2001) })).toMatchObject(invalidAt(box));
    expect(await save(a, sprint, 3, { good: "x" })).toMatchObject({ status: 422 });
    expect(await save(d, sprint, 3, text)).toMatchObject(NOT_FOUND);
    expect((await save(a, sprint, 3, { ...text, good: "đ".repeat(2000) })).status).toBe(200);
  });
});
