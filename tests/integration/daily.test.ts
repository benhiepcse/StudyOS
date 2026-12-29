import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as dayRoute from "@/app/api/v1/calendar/day/route";
import * as transitionRoute from "@/app/api/v1/tasks/[id]/transition/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import * as blocksRoute from "@/app/api/v1/time-blocks/route";
import type { DailyDTO } from "@/modules/calendar/domain";
import type { RouteHandler } from "@/shared/http/route";
import { cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: [RegExp, Partial<Record<string, RouteHandler>>][] = [
  [/^\/calendar\/day$/, dayRoute],
  [/^\/tasks$/, tasksRoute],
  [/^\/tasks\/(?<id>[^/]+)\/transition$/, transitionRoute],
  [/^\/time-blocks$/, blocksRoute],
];

async function ok(user: string, method: string, path: string, body?: unknown, version?: number) {
  const url = new URL(`http://studyos.test/api/v1${path}`);
  const [pattern, handlers] = ROUTES.find(([regex]) => regex.test(url.pathname.slice(7)))!;
  const params = { ...pattern.exec(url.pathname.slice(7))!.groups };
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await actor.run(user, () => handlers[method]!(request, { params: Promise.resolve(params) }));
  const { data, error } = await response.json();
  expect({ status: response.status, error }).toEqual({ status: 200, error: undefined });
  return data;
}

let me: string;
let other: string;
beforeAll(async () => {
  [me, other] = await Promise.all([createUser(), createUser()]).then((users) => users.map(({ id }) => id));
});
afterAll(cleanup);

// The profile is in Vietnam. Days far from the present, so that "now" does not move a task between groups.
const PAST = "2020-03-02", FUTURE = "2090-03-06", NEXT = "2090-03-07";
const make = (title: string, due?: { date: string; time?: string }, user = me) => ok(user, "POST", "/tasks", { title, ...(due && { due }) });
const finish = (task: { id: string; version: number }) => ok(me, "POST", `/tasks/${task.id}/transition`, { to: "completed" }, task.version);
const day = async (date?: string, user = me): Promise<DailyDTO> => ok(user, "GET", `/calendar/day${date ? `?date=${date}` : ""}`);
const titles = ({ items }: DailyDTO, group: string) => items.filter((item) => item.group === group).map((item) => item.title);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

describe("GET /calendar/day", () => {
  it("today: what is past its due time is overdue, and another day holds only its own tasks", async () => {
    await make("Trễ lâu", { date: PAST });
    await make("Đúng ngày", { date: FUTURE, time: "23:59" });
    await make("Hôm sau", { date: NEXT });
    await make("Không hạn");
    await make("Của người khác", { date: FUTURE }, other);

    const now = await day();
    expect(now.date).toBe(today());
    expect(titles(now, "overdue")).toEqual(["Trễ lâu"]);
    expect(titles(now, "day")).toEqual([]);

    const later = await day(FUTURE);
    expect(later.items.map((item) => [item.title, item.group])).toEqual([["Đúng ngày", "day"]]);
    // A day of the past shows what was due on it, without a group of overdue ones.
    expect((await day(PAST)).items.map((item) => [item.title, item.group])).toEqual([["Trễ lâu", "day"]]);
  });

  it("a session on the day brings a task there; its due date does not change", async () => {
    const task = await make("Xếp vào ngày khác", { date: NEXT, time: "12:00" });
    await ok(me, "POST", "/time-blocks", { taskId: task.id, start: { date: "2090-03-10", time: "08:00" }, end: { date: "2090-03-10", time: "09:00" } });
    const planned = await day("2090-03-10");
    expect(titles(planned, "day")).toEqual(["Xếp vào ngày khác"]);
    expect(planned.items[0]!.dueAt).toBe("2090-03-07T05:00:00.000Z");
    expect(titles(await day(NEXT), "day")).toContain("Xếp vào ngày khác");
  });

  it("a finished task is done on its due day and on the day it was ticked", async () => {
    await finish(await make("Xong rồi", { date: "2090-04-01" }));
    await finish(await make("Trễ mà xong", { date: PAST }));
    expect(titles(await day("2090-04-01"), "done")).toEqual(["Xong rồi"]);
    const now = await day();
    expect(titles(now, "done").sort()).toEqual(["Trễ mà xong", "Xong rồi"]);
    expect(titles(now, "overdue")).not.toContain("Trễ mà xong");
    expect(now.items.every((item) => item.group !== "done" || item.done)).toBe(true);
  });
});
