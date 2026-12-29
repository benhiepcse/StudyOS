import type { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { RouteHandler } from "@/shared/http/route";
import { admin } from "./helpers";

type Handlers = Partial<Record<string, RouteHandler>>;

/** Gọi route thật như `api()` của trình duyệt gọi. `routes`: đường dẫn, `:id` là tham số duy nhất. */
export function caller(actor: AsyncLocalStorage<string>, routes: Record<string, Handlers>) {
  async function call(user: string, method: string, path: string, body?: unknown, { version, key }: { version?: number; key?: string } = {}) {
    const segments = path.split("?")[0].split("/");
    const place = Math.max(2, segments.findIndex((one) => /^[\da-f-]{36}$/.test(one)));
    const id = routes[segments.join("/")] ? undefined : segments[place];
    if (id) segments[place] = ":id";
    const headers = new Headers();
    if (method !== "GET") headers.set("idempotency-key", key ?? randomUUID());
    if (version !== undefined) headers.set("if-match", `"${version}"`);
    const request = new Request(`http://studyos.test/api/v1${path}`, { method, headers, body: body === undefined || body instanceof Uint8Array ? (body as BodyInit | undefined) : JSON.stringify(body) });
    const handler = routes[segments.join("/")][method]!;
    const response = await actor.run(user, () => handler(request, { params: id ? Promise.resolve({ id }) : undefined }));
    const { data, error } = await response.json();
    return { status: response.status, data, error };
  }
  async function ok(...args: Parameters<typeof call>) {
    const { status, data, error } = await call(...args);
    expect({ status, error }).toEqual({ status: 200, error: undefined });
    return data;
  }
  return { call, ok };
}

export const failure = (status: number, code: string) => ({ status, error: { code } });
export const NOT_FOUND = failure(404, "NOT_FOUND");
export const CONFLICT = failure(409, "VERSION_CONFLICT");
export const invalidAt = (field: string, message: unknown = expect.any(String)) => ({
  status: 422, error: { code: "VALIDATION", details: { fields: { [field]: [message] } } },
});
export const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${user}`;
  return row as unknown as { sync: number; plan: number };
};
/** Đo từng lệnh: `sync_rev` tăng đúng một, `plan_rev` tăng một khi `plan`. Trả kết quả của lệnh. */
export async function measured<T>(user: string, plan: boolean, run: () => Promise<T>): Promise<T> {
  const before = await revisions(user);
  const result = await run();
  expect(await revisions(user)).toEqual({ sync: before.sync + 1, plan: before.plan + (plan ? 1 : 0) });
  return result;
}
