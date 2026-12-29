import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as goalRoute from "@/app/api/v1/goals/[id]/route";
import * as goalsRoute from "@/app/api/v1/goals/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import type { GoalDTO } from "@/modules/goals/domain";
import { transitionTask } from "@/modules/tasks/service";
import { withActor } from "@/shared/db/client";
import { caller, CONFLICT, invalidAt, measured, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/goals": goalsRoute, "/goals/:id": goalRoute, "/subjects": subjectsRoute, "/subjects/:id": subjectRoute,
  "/tasks": tasksRoute, "/tasks/:id": taskRoute,
});
const newUser = async () => (await createUser()).id;
let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

const newSubject = async (user = a): Promise<string> =>
  (await ok(user, "POST", "/subjects", { name: "IELTS", color: "goals", newSemester: { name: "HK1" } })).id;
const newTask = async (user = a, fields: object = {}): Promise<string> => (await ok(user, "POST", "/tasks", { title: "x", ...fields })).id;
const versionOf = async (table: string, id: string): Promise<number> =>
  Number((await admin`select version from ${admin(`app.${table}`)} where id = ${id}`)[0].version);
const turn = async (user: string, id: string, to: "completed" | "todo") =>
  withActor(user, async (tx) => transitionTask(tx, id, await versionOf("tasks", id), to));
const remove = async (user: string, kind: "tasks" | "subjects", id: string) =>
  ok(user, "DELETE", `/${kind}/${id}`, undefined, { version: await versionOf(kind, id) });
const newGoal = (user: string, fields: object = {}): Promise<GoalDTO> =>
  ok(user, "POST", "/goals", { title: "Đạt 7.5", period: "year", dueOn: "2030-12-31", ...fields });
const state = async (user: string, id: string) => {
  const { done, total, finished } = await ok(user, "GET", `/goals/${id}`);
  return [done, total, finished];
};
const taskIds = (goal: GoalDTO) => goal.tasks.map(({ id }) => id);

describe("mục tiêu và tiến độ", () => {
  it("tạo, đọc, sửa, xóa; xóa mục tiêu không xóa task", async () => {
    const user = await newUser();
    const [subject, task] = [await newSubject(user), await newTask(user, { title: "Nghe", due: { date: "2030-02-01" } })];
    const goal = await newGoal(user, { title: " Đạt 7.5 ", taskIds: [task, task] });
    expect(goal).toEqual({
      id: expect.any(String), title: "Đạt 7.5", period: "year", dueOn: "2030-12-31", subjectIds: [], taskIds: [task], topicIds: [], topicNames: [],
      done: 0, total: 1, lessonsLeft: 0, finished: false, overdue: false, version: 1,
      tasks: [{ id: task, title: "Nghe", subjectId: null, priority: "medium", status: "todo", dueAt: "2030-02-01T16:59:00.000Z", version: 1, reason: null }],
    });
    expect(await ok(user, "GET", `/goals/${goal.id}`)).toEqual(goal);
    const path = `/goals/${goal.id}`;
    const edited = await ok(user, "PATCH", path, { title: "IELTS", period: "week", dueOn: "2030-01-06", subjectIds: [subject] }, { version: 1 });
    expect(edited).toMatchObject({ title: "IELTS", period: "week", dueOn: "2030-01-06", subjectIds: [subject], taskIds: [task], version: 2 });
    expect(await ok(user, "PATCH", path, { taskIds: [] }, { version: 2 })).toMatchObject({ subjectIds: [subject], taskIds: [], total: 0 });
    expect(await ok(user, "PATCH", path, { subjectIds: [], taskIds: [task] }, { version: 3 })).toMatchObject({ subjectIds: [], taskIds: [task], total: 1 });
    expect(await ok(user, "DELETE", path, undefined, { version: 4 })).toBeNull();
    expect([await call(user, "GET", path), await ok(user, "GET", "/goals")]).toMatchObject([NOT_FOUND, []]);
    expect((await ok(user, "GET", `/tasks/${task}`)).version).toBe(1);
  });

  it("cả môn gồm task thêm sau: đã xong rồi thì task mới làm mục tiêu quay lại, bỏ dấu cũng vậy", async () => {
    const user = await newUser();
    const subjectId = await newSubject(user);
    const { id } = await newGoal(user, { subjectIds: [subjectId] });
    expect(await state(user, id)).toEqual([0, 0, false]); // chưa có task thì không tự xong
    const first = await newTask(user, { subjectId });
    await turn(user, first, "completed");
    expect(await state(user, id)).toEqual([1, 1, true]);
    const second = await newTask(user, { subjectId });
    expect(await state(user, id)).toEqual([1, 2, false]);
    await turn(user, second, "completed");
    expect(await state(user, id)).toEqual([2, 2, true]);
    await turn(user, first, "todo");
    expect(await state(user, id)).toEqual([1, 2, false]);
    expect(await versionOf("goals", id)).toBe(1);
  });

  it("task nằm trong nhiều mục tiêu; vừa thuộc cả môn vừa được chọn riêng thì đếm một lần", async () => {
    const user = await newUser();
    const [one, two] = [await newSubject(user), await newSubject(user)];
    const [x, y] = [await newTask(user, { subjectId: one }), await newTask(user, { subjectId: two })];
    const year = await newGoal(user, { subjectIds: [one], taskIds: [x, y] });
    const week = await newGoal(user, { taskIds: [x] });
    await turn(user, x, "completed");
    expect([await state(user, year.id), await state(user, week.id)]).toEqual([[1, 2, false], [1, 1, true]]);
  });

  it("thứ tự mục tiêu: chưa xong theo deadline, quá hạn đứng đầu và được đánh dấu; đã xong ở cuối", async () => {
    const user = await newUser();
    const task = await newTask(user);
    await turn(user, task, "completed");
    const [far, late, done, near] = [
      await newGoal(user, { dueOn: "2098-01-01" }), await newGoal(user, { dueOn: "2020-01-01" }),
      await newGoal(user, { dueOn: "2019-01-01", taskIds: [task] }), await newGoal(user, { dueOn: "2097-01-01" }),
    ];
    const list: GoalDTO[] = await ok(user, "GET", "/goals");
    expect(list.map(({ id, overdue }) => [id, overdue])).toEqual([[late.id, true], [near.id, false], [far.id, false], [done.id, false]]);
    // Danh sách không kèm task của mục tiêu đã xong; mở riêng thì có.
    expect(list[3]).toMatchObject({ done: 1, total: 1, finished: true, taskIds: [task], tasks: [] });
    expect(taskIds(await ok(user, "GET", `/goals/${done.id}`))).toEqual([task]);
  });

  it("đến hết ngày deadline theo hồ sơ mới là quá hạn", async () => {
    const user = await newUser();
    const [{ today, yesterday }] = await admin`
      select (now() at time zone 'Pacific/Kiritimati')::date::text as today, ((now() at time zone 'Pacific/Kiritimati')::date - 1)::text as yesterday`;
    await admin`update app.profiles set timezone = 'Pacific/Kiritimati' where id = ${user}`;
    expect([(await newGoal(user, { dueOn: today })).overdue, (await newGoal(user, { dueOn: yesterday })).overdue]).toEqual([false, true]);
  });

  it("task trong mục tiêu có thứ tự và lý do; task không có deadline dùng deadline của mục tiêu", async () => {
    const user = await newUser();
    const make = (title: string, due?: string, priority = "medium") => newTask(user, { title, priority, ...(due && { due: { date: due } }) });
    const ids = [await make("sau", "2031-01-01"), await make("trống"), await make("cao", undefined, "high"), await make("sớm", "2030-01-01", "low")];
    const goal = await newGoal(user, { taskIds: ids });
    expect(goal.tasks.map(({ title, reason }) => [title, reason])).toEqual([["sớm", "due"], ["cao", "priority"], ["trống", "due"], ["sau", null]]);
    await turn(user, ids[3], "completed");
    const { tasks } = await ok(user, "GET", `/goals/${goal.id}`);
    expect(tasks.map(({ title, reason }: { title: string; reason: string }) => [title, reason]))
      .toEqual([["cao", "priority"], ["trống", "due"], ["sau", "unfinished"], ["sớm", null]]);
  });
});

describe("task hoặc môn thay đổi", () => {
  it("xóa task: không còn tính; xóa task cuối cùng thì mục tiêu không tự xong", async () => {
    const user = await newUser();
    const [x, y] = [await newTask(user), await newTask(user)];
    const goal = await newGoal(user, { taskIds: [x, y] });
    await remove(user, "tasks", x);
    expect(await ok(user, "GET", `/goals/${goal.id}`)).toMatchObject({ total: 1, taskIds: [y], finished: false });
    await remove(user, "tasks", y);
    expect(await state(user, goal.id)).toEqual([0, 0, false]);
    // Danh sách task đọc được phải gửi lại được.
    await ok(user, "PATCH", `/goals/${goal.id}`, { taskIds: [] }, { version: 1 });
  });

  it("task đổi môn: rời mục tiêu cả môn cũ, vào mục tiêu cả môn mới, còn ở mục tiêu chọn riêng", async () => {
    const user = await newUser();
    const [one, two] = [await newSubject(user), await newSubject(user)];
    const task = await newTask(user, { subjectId: one });
    const goals = [await newGoal(user, { subjectIds: [one] }), await newGoal(user, { subjectIds: [two] }), await newGoal(user, { taskIds: [task] })];
    const totals = async () => Promise.all(goals.map(async ({ id }) => (await state(user, id))[1]));
    expect(await totals()).toEqual([1, 0, 1]);
    await ok(user, "PATCH", `/tasks/${task}`, { subjectId: two }, { version: 1 });
    expect(await totals()).toEqual([0, 1, 1]);
  });

  it("xóa môn: task còn sống nên mục tiêu giữ chúng thành task riêng, không tự xong, và vẫn xong được", async () => {
    const user = await newUser();
    const subjectId = await newSubject(user);
    const [open, dead, extra] = [await newTask(user, { subjectId }), await newTask(user, { subjectId }), await newTask(user)];
    await remove(user, "tasks", dead);
    await turn(user, extra, "completed");
    const goal = await newGoal(user, { subjectIds: [subjectId], taskIds: [extra] });
    const untouched = await newGoal(user, { taskIds: [extra] });
    // Từng được chọn riêng rồi bỏ: liên kết cũ phải sống lại được.
    const relinked = await newGoal(user, { subjectIds: [subjectId], taskIds: [open] });
    await ok(user, "PATCH", `/goals/${relinked.id}`, { taskIds: [] }, { version: 1 });
    await measured(user, false, () => remove(user, "subjects", subjectId));
    const after = await ok(user, "GET", `/goals/${goal.id}`);
    expect(after).toMatchObject({ subjectIds: [], done: 1, total: 2, finished: false, version: 2 });
    expect(taskIds(after).sort()).toEqual([open, extra].sort());
    expect(await ok(user, "GET", `/goals/${relinked.id}`)).toMatchObject({ subjectIds: [], taskIds: [open], version: 3 });
    expect(await versionOf("goals", untouched.id)).toBe(1);
    await turn(user, open, "completed");
    expect(await state(user, goal.id)).toEqual([2, 2, true]);
  });

  it("lưu trữ môn không đổi mục tiêu", async () => {
    const user = await newUser();
    const subjectId = await newSubject(user);
    await newTask(user, { subjectId });
    const { id } = await newGoal(user, { subjectIds: [subjectId] });
    await ok(user, "PATCH", `/subjects/${subjectId}`, { archived: true }, { version: 1 });
    expect(await ok(user, "GET", `/goals/${id}`)).toMatchObject({ subjectIds: [subjectId], total: 1, finished: false });
  });
});

describe("quyền, phiên bản, đồng bộ", () => {
  it("bản cũ → VERSION_CONFLICT; của người khác giống hệt không có, 0 dòng bằng SQL", async () => {
    const { id } = await newGoal(a, { subjectIds: [await newSubject()], taskIds: [await newTask()] });
    await ok(a, "PATCH", `/goals/${id}`, { title: "Mới" }, { version: 1 });
    expect(await call(a, "PATCH", `/goals/${id}`, { title: "Đè" }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await call(a, "DELETE", `/goals/${id}`, undefined, { version: 1 })).toMatchObject(CONFLICT);
    for (const [method, body] of [["GET"], ["PATCH", { title: "Lấy" }], ["DELETE"]] as const) {
      const theirs = await call(b, method, `/goals/${id}`, body, { version: 2 });
      expect(theirs).toMatchObject(NOT_FOUND);
      expect(theirs).toEqual(await call(b, method, `/goals/${randomUUID()}`, body, { version: 2 }));
    }
    await withActor(b, async (tx) => {
      for (const table of ["goals", "goal_subjects", "goal_tasks"]) {
        expect(await tx`select 1 from ${tx(`app.${table}`)} where user_id = ${a}`).toHaveLength(0);
        expect((await tx`update ${tx(`app.${table}`)} set deleted_at = now()`).count).toBe(0);
      }
    });
  });

  it("không gắn được môn hay task của người khác hoặc đã xóa, qua API và ngay trong database", async () => {
    const mine = await newGoal(a);
    const [theirSubject, theirTask, goneSubject, goneTask] = [await newSubject(b), await newTask(b), await newSubject(), await newTask()];
    await remove(a, "subjects", goneSubject);
    await remove(a, "tasks", goneTask);
    const own = await newTask();
    for (const id of [theirSubject, goneSubject, randomUUID()]) {
      expect(await call(a, "PATCH", `/goals/${mine.id}`, { subjectIds: [id] }, { version: 1 })).toMatchObject(invalidAt("subjectIds"));
    }
    for (const id of [theirTask, goneTask, randomUUID()]) {
      const refused = await call(a, "POST", "/goals", { title: "x", period: "week", dueOn: "2030-01-01", taskIds: [own, id] });
      expect(refused).toMatchObject(invalidAt("taskIds"));
    }
    const link = (table: string, column: string, id: string) => withActor(a, (tx) => tx`
      insert into ${tx(`app.${table}`)} (goal_id, user_id, ${tx(column)}) values (${mine.id}, ${a}, ${id})`);
    await expect(link("goal_subjects", "subject_id", theirSubject)).rejects.toMatchObject({ code: "23503" });
    await expect(link("goal_tasks", "task_id", theirTask)).rejects.toMatchObject({ code: "23503" });
    expect(await ok(a, "GET", `/goals/${mine.id}`)).toEqual(mine);
  });

  it("mỗi lệnh ghi tăng sync_rev một, không tăng plan_rev; lệnh hỏng và lệnh đọc không tăng", async () => {
    const user = await newUser();
    const task = await newTask(user);
    const { id } = await measured(user, false, () => newGoal(user, { taskIds: [task] }));
    await measured(user, false, () => ok(user, "PATCH", `/goals/${id}`, { taskIds: [] }, { version: 1 }));
    const before = await revisions(user);
    await call(user, "PATCH", `/goals/${id}`, { title: "Đè" }, { version: 1 });
    await call(user, "PATCH", `/goals/${id}`, { taskIds: [randomUUID()] }, { version: 2 });
    await ok(user, "GET", "/goals");
    expect(await revisions(user)).toEqual(before);
    await measured(user, false, () => ok(user, "DELETE", `/goals/${id}`, undefined, { version: 2 }));
  });

  it.each([
    [{ title: " " }, "title", "Nhập tên mục tiêu."],
    [{ period: "day" }, "period", "Chọn tuần, tháng hoặc năm."],
    [{ dueOn: "2030-02-30" }, "dueOn", expect.any(String)],
    [{ taskIds: ["abc"] }, "taskIds.0", expect.any(String)],
    [{ finished: true }, "_", expect.stringContaining('"finished"')],
  ])("POST %j → lỗi ở %s", async (fields, field, message) => {
    expect(await call(a, "POST", "/goals", { title: "x", period: "week", dueOn: "2030-01-01", ...fields })).toMatchObject(invalidAt(field, message));
  });

  it("PATCH rỗng → 422; app_runtime không xóa hẳn được", async () => {
    const { id } = await newGoal(a);
    expect(await call(a, "PATCH", `/goals/${id}`, {}, { version: 1 })).toMatchObject(invalidAt("_", "Không có thay đổi nào để lưu."));
    for (const table of ["goals", "goal_subjects", "goal_tasks"]) {
      await expect(withActor(a, (tx) => tx`delete from ${tx(`app.${table}`)}`)).rejects.toMatchObject({ code: "42501" });
    }
  });
});
