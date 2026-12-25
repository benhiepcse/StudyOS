import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/v1/me/route";
import { DEFAULT_POMODORO, DEFAULT_REMINDERS } from "@/modules/identity/schema";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
afterAll(cleanup);

async function call(user: string, body?: unknown, version?: number) {
  const headers = new Headers({ "idempotency-key": randomUUID() });
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const url = "http://studyos.test/api/v1/me";
  const request = body === undefined ? new Request(url) : new Request(url, { method: "PATCH", headers, body: JSON.stringify(body) });
  const response = await actor.run(user, () => (body === undefined ? GET : PATCH)(request, { params: undefined }));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}
const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev, plan_rev from app.user_state where user_id = ${user}`;
  return [Number(row.sync_rev), Number(row.plan_rev)];
};

describe("hồ sơ", () => {
  it("sửa từng phần, giữ nguyên trường không gửi, không đụng người khác", async () => {
    const [a, b] = [(await createUser()).id, (await createUser()).id];
    const before = (await call(a)).data, other = (await call(b)).data;
    expect(before).toMatchObject({ timezone: "Asia/Ho_Chi_Minh", weekStart: 1, version: 1 });
    const saved = await call(a, { displayName: "  Lê Minh  ", weekStart: 0 }, 1);
    expect(saved).toMatchObject({ status: 200, data: { ...before, displayName: "Lê Minh", weekStart: 0, version: 2 } });
    expect((await call(a)).data).toEqual(saved.data);
    expect((await call(b)).data).toEqual(other);
  });

  it("bản cũ bị từ chối và không ghi gì", async () => {
    const { id } = await createUser();
    await call(id, { displayName: "Một" }, 1);
    const revs = await revisions(id);
    expect(await call(id, { displayName: "Hai" }, 1)).toMatchObject({ status: 409, error: { code: "VERSION_CONFLICT" } });
    expect((await call(id)).data).toMatchObject({ displayName: "Một", version: 2 });
    expect(await revisions(id)).toEqual(revs);
  });

  it("mọi lần lưu tăng sync_rev; chỉ đổi múi giờ mới tăng plan_rev", async () => {
    const { id } = await createUser();
    const [sync, plan] = await revisions(id);
    await call(id, { displayName: "An", timezone: "Asia/Ho_Chi_Minh" }, 1);
    expect(await revisions(id)).toEqual([sync + 1, plan]);
    await call(id, { timezone: "Europe/London" }, 2);
    expect(await revisions(id)).toEqual([sync + 2, plan + 1]);
  });

  it("nhắc hạn, giờ yên lặng, Pomodoro: mặc định, sửa từng phần, tắt, và không đụng phần khác của settings", async () => {
    const { id } = await createUser();
    const before = (await call(id)).data;
    expect(before).toMatchObject({ reminders: DEFAULT_REMINDERS, quietHours: null, pomodoro: DEFAULT_POMODORO });
    // SQL có mặc định riêng của nó: hai bên phải luôn giống nhau.
    for (const [type, { on, before: marks }] of Object.entries(DEFAULT_REMINDERS)) {
      const [row] = await admin`select app.reminder_marks('{}', ${type}) as marks`;
      expect(row.marks, type).toEqual(on ? marks : []);
    }
    await admin`update app.profiles set settings = '{"khác": 1}' where id = ${id}`;
    const patch = { reminders: { task: { on: true, before: [120, 360, 120] } }, quietHours: { from: "22:00", to: "07:00" } };
    const [sync, plan] = await revisions(id);
    const saved = (await call(id, patch, 1)).data;
    expect(saved).toMatchObject({ reminders: { ...DEFAULT_REMINDERS, task: { on: true, before: [360, 120] } }, quietHours: patch.quietHours, version: 2 });
    expect(await revisions(id)).toEqual([sync + 1, plan]);
    const pomodoro = { focusMin: 50, breakMin: 10, longBreakMin: 20, rounds: 3 };
    await call(id, { reminders: { exam: { on: false, before: [1440] } }, pomodoro }, 2);
    expect((await call(id, { quietHours: null, displayName: "An" }, 3)).data).toMatchObject({
      reminders: { ...DEFAULT_REMINDERS, task: { on: true, before: [360, 120] }, exam: { on: false, before: [1440] } }, quietHours: null, pomodoro,
    });
    const [row] = await admin`select settings, quiet_hours from app.profiles where id = ${id}`;
    expect(row).toMatchObject({ settings: { khác: 1 }, quiet_hours: {} });
    expect(Object.keys(row.settings.reminders).sort()).toEqual(["exam", "task"]);
  });

  it("cài đặt hỏng trong database đọc ra là mặc định, ở cả màn hình lẫn lời nhắc", async () => {
    const { id } = await createUser();
    const broken = { reminders: { task: { on: "có", before: ["x", 1.5, {}] }, exam: 5, meeting: { before: "x" } }, pomodoro: [] };
    await admin`update app.profiles set settings = ${admin.json(broken)}, quiet_hours = '{"from": "25:00", "to": 7}' where id = ${id}`;
    expect((await call(id)).data).toMatchObject({ reminders: DEFAULT_REMINDERS, quietHours: null, pomodoro: DEFAULT_POMODORO });
    for (const type of ["task", "exam", "meeting"]) await admin`select app.reminder_marks(settings, ${type}) from app.profiles where id = ${id}`;
    expect([...await admin`select q.* from app.profiles, app.quiet_window(quiet_hours, timezone, now()) q where id = ${id}`])
      .toEqual([]);
  });

  it.each([
    [{ reminders: { task: { on: true, before: [] } } }], [{ reminders: { task: { on: true, before: [7] } } }], [{ reminders: { task: { on: true } } }],
    [{ reminders: { khác: { on: true, before: [10] } } }], [{ quietHours: { from: "22:00", to: "22:00" } }], [{ quietHours: { from: "22", to: "07:00" } }],
    [{ pomodoro: { focusMin: 0, breakMin: 5, longBreakMin: 15, rounds: 4 } }],
    [{ displayName: "   " }], [{ displayName: "x".repeat(81) }], [{ timezone: "UTC+7" }], [{ timezone: "Asia/Khong_Co" }],
    [{ weekStart: 7 }], [{ weekStart: 1.5 }], [{}], [{ version: 9, displayName: "An" }],
  ])("từ chối %j", async (body) => {
    const { id } = await createUser();
    expect((await call(id, body, 1)).status).toBe(422);
    expect((await call(id)).data.version).toBe(1);
  });
});
