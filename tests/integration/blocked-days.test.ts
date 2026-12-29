import { afterAll, expect, it, vi } from "vitest";
import * as exception from "@/app/api/v1/availability/exceptions/[id]/route";
import * as exceptions from "@/app/api/v1/availability/exceptions/route";
import * as availability from "@/app/api/v1/availability/route";
import * as busy from "@/app/api/v1/hubs/[id]/busy-days/route";
import * as apply from "@/app/api/v1/schedule-plans/[id]/apply/route";
import * as plans from "@/app/api/v1/schedule-plans/route";
import * as taskRoute from "@/app/api/v1/tasks/[id]/route";
import * as transition from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasks from "@/app/api/v1/tasks/route";
import * as blocks from "@/app/api/v1/time-blocks/route";
import type { ExceptionDTO, PlanDTO } from "@/modules/scheduling/dto";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import { type Tx, withActor } from "@/shared/db/client";
import { addDays, localParts } from "@/shared/time/local";
import { caller, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

// Chặn ngày bận: mọi thứ app tự đặt đều tránh ngày đó, và bạn cùng nhóm chỉ biết là bận.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
afterAll(cleanup);
const { call, ok } = caller(actor, {
  "/availability": availability, "/availability/exceptions": exceptions, "/availability/exceptions/:id": exception, "/hubs/:id/busy-days": busy,
  "/schedule-plans": plans, "/schedule-plans/:id/apply": apply, "/tasks": tasks, "/tasks/:id": taskRoute, "/tasks/:id/transition": transition, "/time-blocks": blocks,
} as never);

const ZONE = "Asia/Ho_Chi_Minh";
const day = (n: number) => addDays(localParts(Date.now(), ZONE).date, n);
const dateOf = (at: string) => localParts(at, ZONE).date;
const block = (user: string, from: number, to = from, kind = "busy") => ok(user, "POST", "/availability/exceptions", { kind, date: day(from), ...(to > from && { until: day(to) }) });
const daily = { kind: "daily" };

it("chặn một khoảng ngày: mỗi ngày một dòng, chặn chồng lên thì không có dòng thứ hai, bỏ chặn từng ngày được", async () => {
  const [a] = await createProfiles(["An"]);
  const first = await measured(a, true, () => block(a, 3, 5));
  expect(first.exceptions.map((one: ExceptionDTO) => [one.kind, dateOf(one.startAt)])).toEqual([3, 4, 5].map((n) => ["busy", day(n)]));
  const more = await block(a, 4, 6);
  expect(more.exceptions).toHaveLength(4);
  const left = await ok(a, "DELETE", `/availability/exceptions/${more.exceptions[1].id}`);
  expect(left.exceptions.map((one: ExceptionDTO) => dateOf(one.startAt))).toEqual([day(3), day(5), day(6)]);
  const send = (body: object) => call(a, "POST", "/availability/exceptions", { kind: "busy", date: day(3), ...body });
  expect(await send({ until: day(2) })).toMatchObject(invalidAt("until"));
  expect(await send({ until: day(63) })).toMatchObject(invalidAt("until"));
  expect(await send({ until: day(4), start: "08:00", end: "09:00" })).toMatchObject(invalidAt("until"));
});

it("đề xuất xếp lịch không đặt gì vào ngày chặn, và dời phiên đang nằm ở đó", async () => {
  const [a] = await createProfiles(["An"]);
  const task = await ok(a, "POST", "/tasks", { title: "Báo cáo", estimatedMin: 60, due: { date: day(6) } });
  await ok(a, "POST", "/time-blocks", { taskId: task.id, start: { date: day(2), time: "09:00" }, end: { date: day(2), time: "10:00" } });
  await block(a, 1, 3);
  const plan: PlanDTO = await ok(a, "POST", "/schedule-plans", { trigger: "optimize_range", from: day(1), to: day(7) });
  await ok(a, "POST", `/schedule-plans/${plan.id}/apply`, {});
  const placed = await admin`select start_at from app.time_blocks where user_id = ${a} and deleted_at is null and placement = 'placed'`;
  expect(placed).toHaveLength(1);
  expect([day(4), day(5), day(6)]).toContain(dateOf(placed[0].start_at.toISOString()));
});

it("việc lặp lại: buổi đầu, buổi sau và buổi đang chờ đều tránh ngày chặn; ngày nghỉ cũng vậy, giờ bận lẻ thì không", async () => {
  const [a] = await createProfiles(["An"]);
  const add = (more: object) => ok(a, "POST", "/tasks", { title: "Từ vựng", repeat: daily, ...more });
  await block(a, 1, 1, "break");
  const plain = await add({ due: { date: day(1), time: "20:00" } }), timed = await add({ due: { date: day(0), time: "23:59" }, estimatedMin: 30 });
  expect(localParts(plain.dueAt, ZONE)).toEqual({ date: day(2), time: "20:00" });
  const done = await ok(a, "POST", `/tasks/${timed.id}/transition`, { to: "completed" }, { version: 1 });
  expect(dateOf(done.next.dueAt)).toBe(day(2));

  const answer = await block(a, 2, 3);
  expect(answer.moved).toBe(2);
  expect(localParts((await ok(a, "GET", `/tasks/${plain.id}`)).dueAt, ZONE)).toEqual({ date: day(4), time: "20:00" });
  expect(await ok(a, "GET", `/tasks/${done.next.id}`)).toMatchObject({ version: 2 });
  expect((await ok(a, "POST", "/availability/exceptions", { kind: "busy", date: day(4), start: "08:00", end: "12:00" })).moved).toBe(0);
});

it("hết khoảng lặp mà chỉ còn ngày chặn thì buổi đang chờ ở yên; task thường không bị đổi hạn", async () => {
  const [a] = await createProfiles(["An"]);
  const last = await ok(a, "POST", "/tasks", { title: "Buổi cuối", repeat: { ...daily, until: day(1) }, due: { date: day(1) } });
  const plain = await ok(a, "POST", "/tasks", { title: "Nộp bài", due: { date: day(1) } });
  expect((await block(a, 1)).moved).toBe(0);
  for (const { id } of [last, plain]) expect(await ok(a, "GET", `/tasks/${id}`)).toMatchObject({ version: 1 });
  expect(await call(a, "POST", "/tasks", { title: "x", repeat: { ...daily, until: day(1) }, due: { date: day(1) } })).toMatchObject(invalidAt("repeat.until"));
});

it("nhóm chỉ thấy ngày bận cả ngày của thành viên đang ở trong nhóm; người ngoài và người đã rời không thấy gì", async () => {
  const [a, b, c] = await createProfiles(["An", "Bình", "Chi"]) as [string, string, string];
  const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);
  const [hub, invite] = await as(a, async (tx) => {
    const { id } = await createHub(tx, { name: "Nhóm", color: "hub" });
    return [id, await createInvite(tx, id, 7)] as const;
  });
  const { code } = await withCode(a, hub, invite);
  await as(b, (tx) => joinHub(tx, code!));
  await block(b, 2);
  await block(b, 3, 3, "break");
  await ok(b, "POST", "/availability/exceptions", { kind: "busy", date: day(4), start: "08:00", end: "18:00" });
  await block(c, 2);
  const seen = await ok(a, "GET", `/hubs/${hub}/busy-days`);
  expect(seen).toEqual([{ userId: b, startAt: new Date(`${day(2)}T00:00:00+07:00`).toISOString(), endAt: new Date(`${day(3)}T00:00:00+07:00`).toISOString() }]);
  expect(await call(c, "GET", `/hubs/${hub}/busy-days`)).toMatchObject(NOT_FOUND);
  // Bảng gốc vẫn chỉ của mình, và hàm tự hỏi quyền chứ không dựa vào route.
  expect(await as(a, (tx) => tx`select 1 from app.availability_exceptions`)).toHaveLength(0);
  expect(await as(c, (tx) => tx`select * from app.hub_busy_days(${hub})`)).toHaveLength(0);
  await as(b, (tx) => leaveHub(tx, hub));
  expect(await ok(a, "GET", `/hubs/${hub}/busy-days`)).toEqual([]);
  expect(await call(b, "GET", `/hubs/${hub}/busy-days`)).toMatchObject(NOT_FOUND);
});
