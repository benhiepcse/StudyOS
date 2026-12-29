import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as checklistRoute from "@/app/api/v1/tasks/[id]/checklist/route";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as transitionRoute from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import * as blocksRoute from "@/app/api/v1/time-blocks/route";
import { addDays, localParts, weekdayOf } from "@/shared/time/local";
import { caller, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

// Việc lặp lại: lần sau chỉ có khi lần này xong, và được rút lại khi bỏ dấu.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, {
  "/tasks": tasksRoute, "/tasks/:id": taskRoute, "/tasks/:id/transition": transitionRoute, "/tasks/:id/checklist": checklistRoute, "/time-blocks": blocksRoute,
} as never);
const ZONE = "Asia/Ho_Chi_Minh";
let a: string, today: string;
beforeAll(async () => {
  [a] = (await createProfiles(["An"])) as [string];
  await admin`update app.profiles set timezone = ${ZONE} where id = ${a}`;
  today = localParts(Date.now(), ZONE).date;
});
afterAll(cleanup);

const add = (more: object) => ok(a, "POST", "/tasks", { title: "Ôn từ vựng", ...more });
const tick = (task: { id: string; version: number }, to = "completed") => ok(a, "POST", `/tasks/${task.id}/transition`, { to }, { version: task.version });
const daily = { kind: "daily" };

it("xong thì lần sau hiện ra, chép cả danh sách con nhưng chưa đánh dấu", async () => {
  const task = await add({ repeat: daily, due: { date: today, time: "20:00" }, estimatedMin: 30, priority: "high" });
  const listed = await ok(a, "POST", `/tasks/${task.id}/checklist`, { title: "20 từ mới" });
  const done = await measured(a, true, () => tick(listed));
  expect(localParts(done.next.dueAt, ZONE)).toEqual({ date: addDays(today, 1), time: "20:00" });
  expect(await ok(a, "GET", `/tasks/${done.next.id}`)).toMatchObject({
    title: "Ôn từ vựng", repeat: daily, estimatedMin: 30, remainingMin: 30, priority: "high", status: "todo", version: 1, checklist: [{ title: "20 từ mới", checked: false }],
  });
});

it("không chọn hạn thì hạn là ngày gần nhất đúng lịch; hạn không bỏ được khi còn lặp lại", async () => {
  const day = (weekdayOf(today) + 2) % 7;
  const task = await add({ repeat: { kind: "weekly", days: [day, day] } });
  expect(task.repeat).toEqual({ kind: "weekly", days: [day] });
  expect(localParts(task.dueAt, ZONE)).toEqual({ date: addDays(today, 2), time: "23:59" });
  expect(await call(a, "PATCH", `/tasks/${task.id}`, { due: null }, { version: 1 })).toMatchObject(invalidAt("due"));
  expect(await ok(a, "PATCH", `/tasks/${task.id}`, { due: null, repeat: null }, { version: 1 })).toMatchObject({ dueAt: null, repeat: null });
  expect(await call(a, "POST", "/tasks", { title: "x", repeat: { kind: "weekly", days: [] } })).toMatchObject(invalidAt("repeat.days"));
});

it("bỏ dấu thì rút lại lần sau, đánh dấu lại thì có lại, không bao giờ có hai", async () => {
  const task = await add({ repeat: daily });
  const done = await tick(task), opened = await tick(done, "todo");
  expect(await call(a, "GET", `/tasks/${done.next.id}`)).toMatchObject(NOT_FOUND);
  const again = await tick(opened);
  expect(again.next.id).not.toBe(done.next.id);
  // Lần sau đã được sửa thì ở lại, và đánh dấu lại không tạo thêm.
  await ok(a, "PATCH", `/tasks/${again.next.id}`, { priority: "low" }, { version: 1 });
  const third = await tick(await tick(again, "todo"));
  expect(third.next).toBeNull();
  const [{ count }] = await admin`select count(*)::int as count from app.tasks where repeat_of = ${task.id} and deleted_at is null`;
  expect(count).toBe(1);
});

it("lần sau đã được xếp giờ thì bỏ dấu không xóa nó", async () => {
  const done = await tick(await add({ repeat: daily }));
  await ok(a, "POST", "/time-blocks", { taskId: done.next.id, start: { date: "2030-02-01", time: "08:00" }, end: { date: "2030-02-01", time: "09:00" } });
  await tick(done, "todo");
  expect(await ok(a, "GET", `/tasks/${done.next.id}`)).toMatchObject({ status: "todo" });
});

it("bỏ lỡ nhiều ngày: chỉ còn một lần, của hôm nay", async () => {
  const done = await tick(await add({ repeat: daily, due: { date: addDays(today, -6) } }));
  expect(localParts(done.next.dueAt, ZONE).date).toBe(today);
  expect((await tick(await add({}))).next).toBeNull();
});

it("có ngày kết thúc: hết khoảng thì thôi", async () => {
  const task = await add({ repeat: { kind: "daily", until: addDays(today, 1) } });
  const second = (await tick(task)).next;
  expect(localParts(second.dueAt, ZONE).date).toBe(addDays(today, 1));
  expect((await tick({ id: second.id, version: 1 })).next).toBeNull();
  expect(await call(a, "POST", "/tasks", { title: "x", repeat: { kind: "daily", until: addDays(today, -1) } })).toMatchObject(invalidAt("repeat.until"));
});

it("ngày đã đủ 8 giờ thì môn thứ năm, dù 1 phút, sang ngày khác; phiên của việc khác cũng được tính", async () => {
  const [b] = (await createProfiles(["Bình"])) as [string];
  const limits = { dailyCapMin: 480, weekendCapMin: 480, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 };
  await admin`update app.profiles set timezone = ${ZONE}, settings = ${admin.json({ schedule: limits })} where id = ${b}`;
  const from = addDays(today, 3), next = addDays(from, 1), study = (estimatedMin: number, more = {}) => ok(b, "POST", "/tasks", { title: "Toán", repeat: daily, due: { date: from }, estimatedMin, ...more });
  const dateOf = (task: { dueAt: string }) => localParts(task.dueAt, ZONE).date;
  const four = [];
  for (let i = 0; i < 4; i++) four.push(await study(120));
  expect(four.map(dateOf)).toEqual([from, from, from, from]);
  expect(dateOf(await study(1))).toBe(next);
  const other = await ok(b, "POST", "/tasks", { title: "Việc khác" });
  await ok(b, "POST", "/time-blocks", { taskId: other.id, start: { date: next, time: "08:00" }, end: { date: next, time: "15:59" } });
  expect(dateOf(await study(1, { due: { date: next } }))).toBe(addDays(next, 1));
  expect(await call(b, "POST", "/tasks", { title: "x", repeat: { kind: "daily", until: from }, due: { date: from }, estimatedMin: 1 })).toMatchObject(invalidAt("repeat.until"));
  expect(await call(b, "POST", "/tasks", { title: "x", repeat: daily, estimatedMin: 481 })).toMatchObject(invalidAt("estimatedMin"));
});
