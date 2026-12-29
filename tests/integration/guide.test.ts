import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as oneRoute from "@/app/api/v1/guides/[id]/progress/route";
import * as listRoute from "@/app/api/v1/guides/progress/route";
import { caller, measured, NOT_FOUND } from "./caller";
import { cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, { "/guides/progress": listRoute, "/guides/:id/progress": oneRoute });
let a: string;
let b: string;
beforeAll(async () => { [a, b] = (await Promise.all([createUser(), createUser()])).map(({ id }) => id) as [string, string]; });
afterAll(cleanup);
const put = (user: string, id: string, input: object) => ok(user, "PUT", `/guides/${id}/progress`, { version: 1, step: 0, status: "started", ...input });

it("lưu bước đang xem, giữ dấu đã xem, và bản mới của bài thì xem lại", async () => {
  expect(await ok(a, "GET", "/guides/progress")).toEqual([]);
  await measured(a, false, () => put(a, "lam-quen", { step: 2 }));
  expect(await ok(a, "GET", "/guides/progress")).toEqual([{ guideId: "lam-quen", version: 1, step: 2, status: "started" }]);
  await put(a, "lam-quen", { status: "completed" });
  expect(await put(a, "lam-quen", { step: 1 })).toMatchObject({ status: "completed" });
  expect(await put(a, "lam-quen", { version: 2, step: 1 })).toMatchObject({ version: 2, status: "started" });
  expect(await ok(b, "GET", "/guides/progress")).toEqual([]);
});

it("bài không có thì trả 404", async () => {
  expect(await call(a, "PUT", "/guides/khong-co/progress", { version: 1, step: 0, status: "started" })).toMatchObject(NOT_FOUND);
});
