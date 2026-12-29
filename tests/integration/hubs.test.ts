import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as activityRoute from "@/app/api/v1/hubs/[id]/activity/route";
import * as inviteRoute from "@/app/api/v1/hubs/[id]/invites/[inviteId]/route";
import * as invitesRoute from "@/app/api/v1/hubs/[id]/invites/route";
import * as leaveRoute from "@/app/api/v1/hubs/[id]/leave/route";
import * as membersRoute from "@/app/api/v1/hubs/[id]/members/route";
import * as restoreRoute from "@/app/api/v1/hubs/[id]/restore/route";
import * as hubRoute from "@/app/api/v1/hubs/[id]/route";
import * as previewRoute from "@/app/api/v1/hubs/join/preview/route";
import * as joinRoute from "@/app/api/v1/hubs/join/route";
import * as hubsRoute from "@/app/api/v1/hubs/route";
import * as readRoute from "@/app/api/v1/notifications/read/route";
import type { ActivityDTO, HubDTO, InviteDTO, MemberDTO } from "@/modules/hubs/domain";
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
  [/^\/hubs$/, hubsRoute],
  [/^\/hubs\/join$/, joinRoute],
  [/^\/hubs\/join\/preview$/, previewRoute],
  [/^\/hubs\/(?<id>[^/]+)$/, hubRoute],
  [/^\/hubs\/(?<id>[^/]+)\/members$/, membersRoute],
  [/^\/hubs\/(?<id>[^/]+)\/invites$/, invitesRoute],
  [/^\/hubs\/(?<id>[^/]+)\/invites\/(?<inviteId>[^/]+)$/, inviteRoute],
  [/^\/hubs\/(?<id>[^/]+)\/leave$/, leaveRoute],
  [/^\/hubs\/(?<id>[^/]+)\/restore$/, restoreRoute],
  [/^\/hubs\/(?<id>[^/]+)\/activity$/, activityRoute],
  [/^\/notifications\/read$/, readRoute],
];

let [a, b, c, d]: string[] = [];
beforeAll(async () => {
  [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
});
afterAll(cleanup);

type Options = { version?: number; key?: string };
async function call(user: string, method: string, path: string, body?: unknown, { version, key }: Options = {}) {
  const pathname = path.split("?")[0];
  const [pattern, handlers] = ROUTES.find(([regex]) => regex.test(pathname))!;
  const params = { ...pattern.exec(pathname)!.groups };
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

const newHub = (user = a, fields: object = {}): Promise<HubDTO> => ok(user, "POST", "/hubs", { name: "Nhóm", color: "hub", ...fields });
const newInvite = (user: string, hub: { id: string }, body: object = {}): Promise<InviteDTO> => ok(user, "POST", `/hubs/${hub.id}/invites`, body);
const join = (user: string, { code }: InviteDTO): Promise<HubDTO> => ok(user, "POST", "/hubs/join", { code });
const leave = (user: string, hub: { id: string }) => call(user, "POST", `/hubs/${hub.id}/leave`);
/** Hub do người đầu tiên tạo, những người còn lại vào bằng mã. */
async function hubOf(first: string, ...others: string[]): Promise<HubDTO> {
  const hub = await newHub(first);
  const invite = await newInvite(first, hub);
  for (const user of others) await join(user, invite);
  return hub;
}
const memberRows = (hub: { id: string }) => admin`select user_id, status from app.hub_members where hub_id = ${hub.id}`;
const state = async (hub: { id: string }) => {
  const [{ deleted }] = await admin`select deleted_at is not null as deleted from app.hubs where id = ${hub.id}`;
  return { deleted, active: (await memberRows(hub)).filter((row) => row.status === "active").map((row) => row.user_id).sort() };
};
const actions = async (hub: { id: string }) =>
  (await admin`select action from app.activity_logs where hub_id = ${hub.id} order by id`).map((row) => row.action);
/** Xóa thành viên bằng biểu quyết được thử ở votes.test.ts; ở đây chỉ cần trạng thái. */
const setRemoved = (hub: { id: string }, user: string) =>
  admin`update app.hub_members set status = 'removed', left_at = now() where hub_id = ${hub.id} and user_id = ${user}`;

const NOT_FOUND = { status: 404, error: { code: "NOT_FOUND" } };
const DENIED = { code: "42501" };
const inHours = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / 3_600_000);

/** Số lần sync_rev của từng người tăng trong lúc chạy `run`. */
async function bumps(users: string[], run: () => Promise<unknown>): Promise<number[]> {
  const read = async () => {
    const rows = await admin`select user_id, sync_rev::int as rev, plan_rev::int as plan from app.user_state where user_id = any(${users}::uuid[])`;
    expect(rows.every((row) => row.plan === 0)).toBe(true); // dữ liệu Hub ở Đợt 7 không đổi lịch của ai
    return new Map(rows.map((row) => [row.user_id, row.rev]));
  };
  const before = await read();
  await run();
  const after = await read();
  return users.map((user) => after.get(user) - before.get(user));
}

/** Các lệnh cùng xếp hàng chờ khóa của Hub, rồi chạy theo đúng thứ tự này. */
const race = <T>(hub: { id: string }, runs: (() => Promise<T>)[]) =>
  queued((tx) => tx`select 1 from app.hubs where id = ${hub.id} for update`, runs);

describe("tạo, đọc, sửa", () => {
  it("tạo Hub: người tạo là thành viên duy nhất, có nhật ký", async () => {
    const hub = await newHub(a, { name: "  Đồ án  ", description: " Môn CNPM " });
    expect(hub).toEqual({
      id: expect.any(String), name: "Đồ án", description: "Môn CNPM", color: "hub", icon: null, avatarTag: null, createdBy: a, memberCount: 1,
      createdAt: expect.any(String), version: 1,
    });
    expect(await ok(a, "GET", `/hubs/${hub.id}`)).toEqual(hub);
    expect(await ok(a, "GET", `/hubs/${hub.id}/members`)).toEqual([
      { userId: a, name: "An", status: "active", joinedAt: expect.any(String), leftAt: null },
    ]);
    expect(await actions(hub)).toEqual(["hub_created"]);
  });

  it.each([
    [{ name: " ", color: "hub" }, "name"],
    [{ name: "x".repeat(81), color: "hub" }, "name"],
    [{ name: "x", color: "#fff" }, "color"],
    [{ name: "x", color: "hub", description: "x".repeat(2001) }, "description"],
    [{ name: "x", color: "hub", createdBy: randomUUID() }, "_"],
  ])("từ chối %j", async (body, field) => {
    const { status, error } = await call(a, "POST", "/hubs", body);
    expect([status, Object.keys(error.details.fields)]).toEqual([422, [field]]);
  });

  it("mọi thành viên sửa được; nhật ký giữ giá trị cũ và mới của đúng trường đã đổi", async () => {
    const hub = await hubOf(a, b);
    const edited = await ok(b, "PATCH", `/hubs/${hub.id}`, { name: "Tên mới", color: "ai", description: "" }, { version: 1 });
    expect(edited).toMatchObject({ name: "Tên mới", color: "ai", description: null, version: 2 });
    const { items: [last] } = await ok(a, "GET", `/hubs/${hub.id}/activity`);
    expect(last).toMatchObject({
      actor: { id: b, name: "Bình" }, action: "hub_edited", resourceType: "hub", resourceId: hub.id,
      diff: { name: { from: "Nhóm", to: "Tên mới" }, color: { from: "hub", to: "ai" } },
    });
    expect(Object.keys(last.diff).sort()).toEqual(["color", "name"]);
    expect(await call(a, "PATCH", `/hubs/${hub.id}`, { name: "Trễ" }, { version: 1 })).toMatchObject({ status: 409, error: { code: "VERSION_CONFLICT" } });
    expect(await call(a, "PATCH", `/hubs/${hub.id}`, {}, { version: 2 })).toMatchObject({ status: 422 });
  });

  it("nhật ký chia trang, mới nhất trước, không sót và không lặp", async () => {
    const hub = await newHub();
    await admin`select app.hub_log(${hub.id}, 'hub_edited', 'hub', ${hub.id}) from generate_series(1, 60)`;
    const first = await ok(a, "GET", `/hubs/${hub.id}/activity`);
    const second = await ok(a, "GET", `/hubs/${hub.id}/activity?cursor=${first.nextCursor}`);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([50, 11, null]);
    const all: number[] = [...first.items, ...second.items].map((item: ActivityDTO) => item.id);
    expect(all).toEqual([...new Set(all)].sort((x, y) => y - x));
    expect(first.items[0].actor).toBeNull(); // không có người gọi: hệ thống ghi
  });
});

describe("quyền", () => {
  it("người tạo và thành viên nhận kết quả giống hệt nhau ở mọi route đọc, và làm được cùng các lệnh", async () => {
    const [x, y] = await createProfiles(["X", "Y"]);
    const hub = await hubOf(x, y);
    for (const path of ["/hubs", `/hubs/${hub.id}`, `/hubs/${hub.id}/members`, `/hubs/${hub.id}/invites`, `/hubs/${hub.id}/activity`]) {
      expect(await ok(y, "GET", path), path).toEqual(await ok(x, "GET", path));
    }
    const answers = [];
    for (const [i, user] of [x, y].entries()) {
      const invite = await newInvite(user, hub);
      const statuses = [
        await call(user, "PATCH", `/hubs/${hub.id}`, { name: `Tên ${i}` }, { version: i + 1 }),
        await call(user, "DELETE", `/hubs/${hub.id}/invites/${invite.id}`),
        await call(user, "POST", `/hubs/${hub.id}/restore`),
      ].map(({ status }) => status);
      answers.push([Object.keys(invite), statuses]);
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0][1]).toEqual([200, 200, 404]);
    // Mỗi người thu hồi được lời mời của người kia.
    const [ofX, ofY] = [await newInvite(x, hub), await newInvite(y, hub)];
    await ok(y, "DELETE", `/hubs/${hub.id}/invites/${ofX.id}`);
    await ok(x, "DELETE", `/hubs/${hub.id}/invites/${ofY.id}`);
    expect([(await leave(x, hub)).status, (await leave(y, hub)).status]).toEqual([200, 200]);
  });

  const outsiders = (hub: { id: string }, invite: { id: string }): [string, string, unknown?, Options?][] => [
    ["GET", `/hubs/${hub.id}`],
    ["PATCH", `/hubs/${hub.id}`, { name: "x" }, { version: 1 }],
    ["GET", `/hubs/${hub.id}/members`],
    ["GET", `/hubs/${hub.id}/invites`],
    ["POST", `/hubs/${hub.id}/invites`, { days: 1 }],
    ["DELETE", `/hubs/${hub.id}/invites/${invite.id}`],
    ["GET", `/hubs/${hub.id}/activity`],
    ["POST", `/hubs/${hub.id}/leave`],
    ["POST", `/hubs/${hub.id}/restore`],
  ];
  const sqlRows = (user: string, hub: { id: string }) => withActor(user, async (tx) => {
    let rows = 0;
    for (const table of ["hub_members", "hub_invites", "activity_logs"]) {
      rows += (await tx`select 1 from app.${tx(table)} where hub_id = ${hub.id}`).count;
    }
    rows += (await tx`select 1 from app.hubs where id = ${hub.id}`).count;
    return rows + (await tx`select * from app.hub_people(${hub.id})`).count;
  });

  it("người ngoài, người đã rời và người bị xóa: 404 ở mọi route, 0 dòng bằng SQL, từ request kế tiếp", async () => {
    const hub = await hubOf(a, b, c);
    const invite = await newInvite(a, hub);
    expect(await sqlRows(b, hub)).toBeGreaterThan(0);
    await ok(b, "POST", `/hubs/${hub.id}/leave`);
    await setRemoved(hub, c);
    for (const user of [b, c, d]) {
      expect(await sqlRows(user, hub)).toBe(0);
      for (const [method, path, body, options] of outsiders(hub, invite)) {
        expect(await call(user, method, path, body, options), `${method} ${path}`).toMatchObject(NOT_FOUND);
      }
      expect(JSON.stringify(await ok(user, "GET", "/hubs"))).not.toContain(hub.id);
    }
    expect((await ok(a, "GET", `/hubs/${hub.id}`)).memberCount).toBe(1);
  });

  it("app_runtime không ghi thẳng được: thành viên, lời mời, nhật ký, thông báo, xóa Hub", async () => {
    const hub = await hubOf(a, b);
    const writes: ((tx: Tx) => PromiseLike<unknown>)[] = [
      (tx) => tx`insert into app.hub_members (hub_id, user_id) values (${hub.id}, ${d})`,
      (tx) => tx`update app.hub_members set status = 'removed', left_at = now() where user_id = ${b}`,
      (tx) => tx`delete from app.hub_members`,
      (tx) => tx`insert into app.hub_invites (id, hub_id, code_digest, expires_at) values (${randomUUID()}, ${hub.id}, ${Buffer.alloc(32)}, now())`,
      (tx) => tx`update app.hub_invites set expires_at = 'infinity'`,
      (tx) => tx`select code_digest from app.hub_invites`,
      (tx) => tx`insert into app.activity_logs (hub_id, action, resource_type, resource_id) values (${hub.id}, 'x', 'hub', ${hub.id})`,
      (tx) => tx`update app.activity_logs set diff = '{}'`,
      (tx) => tx`delete from app.activity_logs`,
      (tx) => tx`insert into app.notifications (user_id, kind, dedup_key) values (${a}, 'x', 'x')`,
      (tx) => tx`update app.notifications set read_at = now()`,
      (tx) => tx`delete from app.notifications`,
      (tx) => tx`insert into app.hubs (name, color) values ('x', 'hub')`,
      (tx) => tx`update app.hubs set deleted_at = now(), delete_reason = 'vote', purge_after = now()`,
      (tx) => tx`update app.hubs set created_by = ${a}`,
      (tx) => tx`delete from app.hubs`,
      (tx) => tx`select app.hub_changed(${hub.id})`,
      (tx) => tx`select app.hub_log(${hub.id}, 'x', 'hub', ${hub.id})`,
      (tx) => tx`select app.hub_notify(${hub.id}, null, 'x', '{}', 'x')`,
      (tx) => tx`select app.hub_trash(${hub.id}, 'vote')`,
      (tx) => tx`select app.send_sync(${b}, 1)`,
      (tx) => tx`select * from app.open_invite(${Buffer.alloc(32)})`,
    ];
    for (const [i, write] of writes.entries()) await expect(withActor(a, async (tx) => write(tx)), `lệnh ${i}`).rejects.toMatchObject(DENIED);
  });

  it("app_runtime chỉ gọi được đúng các hàm đã mở; app_hub không vượt RLS và không đọc được gì ngoài phần của nó", async () => {
    const names = async (role: string, owner: string) => (await admin`
      select proname from pg_proc where pronamespace = 'app'::regnamespace and proowner = ${owner}::regrole
        and has_function_privilege(${role}, oid, 'execute') order by 1`).map((row) => row.proname);
    expect(await names("app_runtime", "app_access")).toEqual(["deleted_hubs", "hub_busy_days", "hub_people", "is_active_member", "my_hubs", "sees_vote"]);
    expect(await names("app_runtime", "app_hub")).toEqual([
      "add_hub_block", "add_hub_checklist_item", "add_hub_comment", "add_hub_dep", "add_hub_link", "cancel_vote", "cast_ballot", "complete_sprint", "create_hub", "create_hub", "create_hub_event",
      "create_hub_label", "create_hub_task", "create_invite", "create_milestone", "create_sprint", "delete_hub_event", "delete_hub_label", "delete_hub_task", "delete_milestone", "delete_sprint",
      "edit_hub_checklist_item", "edit_hub_comment", "edit_hub_event", "edit_hub_label", "edit_hub_task", "edit_milestone", "edit_sprint", "finish_hub_upload", "hub_upload", "join_hub",
      "leave_hub", "move_hub_task", "open_vote", "pin_hub_link", "preview_invite", "read_notifications", "remove_hub_checklist_item", "remove_hub_dep", "remove_hub_file", "remove_hub_link",
      "restore_hub_task", "restore_left_hub", "revoke_invite", "run_sprint", "set_hub_avatar", "set_hub_task_labels", "set_hub_task_part", "set_sprint_retro", "start_hub_upload", "vote_options"]);
    const [role] = await admin`
      select rolcanlogin or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb as wide,
        exists (select 1 from pg_auth_members where member = r.oid) as member, has_schema_privilege(oid, 'app', 'create') as can_create,
        has_column_privilege(oid, 'app.profiles', 'settings', 'select') as settings, has_any_column_privilege(oid, 'app.tasks', 'select') as tasks,
        has_column_privilege(oid, 'app.time_blocks', 'end_at', 'select') as block_ends
      from pg_roles r where rolname = 'app_hub'`;
    expect(role).toEqual({ wide: false, member: false, can_create: false, settings: false, tasks: false, block_ends: false });
    // Với phiên làm việc, app_hub chỉ thấy phiên của task nhóm.
    const [policy] = await admin`select qual, with_check from pg_policies where tablename = 'time_blocks' and roles = '{app_hub}'`;
    expect(policy).toEqual({ qual: "(hub_task_id IS NOT NULL)", with_check: "(hub_task_id IS NOT NULL)" });
  });
});

describe("lời mời", () => {
  it("hạn mặc định 7 ngày, chọn được 1, 7, 30; mọi thành viên xem lại được đúng mã đó", async () => {
    const hub = await hubOf(a, b);
    for (const [body, days] of [[{}, 7], [{ days: 1 }, 1], [{ days: 30 }, 30]] as const) {
      const invite = await newInvite(a, hub, body);
      expect(inHours(invite.expiresAt)).toBe(days * 24);
      expect(invite.code).toMatch(/^[a-z2-7]{26}$/);
      expect(await ok(b, "GET", `/hubs/${hub.id}/invites`)).toContainEqual(invite);
    }
    for (const days of [0, 2, "7", null]) expect((await call(a, "POST", `/hubs/${hub.id}/invites`, { days })).status).toBe(422);
  });

  it("mã không có trong database: chỉ có bản băm; gửi lại cùng khóa thì nhận lại đúng lời mời", async () => {
    const hub = await hubOf(a, b);
    const key = randomUUID();
    const send = () => ok(b, "POST", `/hubs/${hub.id}/invites`, { days: 1 }, { key });
    const invite = await send();
    expect(await send()).toEqual(invite);
    const [saved] = await admin`select response_ref::text as text from app.idempotency_keys where op_id = ${key}`;
    expect(saved.text).toContain(invite.id);
    expect(saved.text).not.toContain(invite.code);
    const [row] = await admin`select to_jsonb(i)::text as text from app.hub_invites i where id = ${invite.id}`;
    expect(row.text).not.toContain(invite.code);
    // Đã rời Hub: gửi lại cùng khóa không lấy được mã nữa.
    await ok(b, "POST", `/hubs/${hub.id}/leave`);
    expect(await send()).toEqual({ ...invite, code: null });
  });

  it("xem trước rồi vào; gõ mã có gạch nối, chữ hoa vẫn được; vào lại lần nữa không đổi gì", async () => {
    const hub = await newHub();
    const invite = await newInvite(a, hub);
    const typed = invite.code!.toUpperCase().replace(/(.{5})/g, "$1-");
    expect(await ok(b, "POST", "/hubs/join/preview", { code: typed })).toEqual({ hubId: null, name: "Nhóm", color: "hub", memberCount: 1 });
    expect(await memberRows(hub)).toHaveLength(1);
    expect(await ok(b, "POST", "/hubs/join", { code: typed })).toMatchObject({ id: hub.id, memberCount: 2 });
    const log = await actions(hub);
    expect(await bumps([a, b], () => join(b, invite))).toEqual([0, 0]);
    expect(await ok(b, "POST", "/hubs/join/preview", { code: typed })).toMatchObject({ hubId: hub.id, memberCount: 2 });
    expect(await memberRows(hub)).toHaveLength(2);
    expect(await actions(hub)).toEqual(log);
    const [row] = await admin`select invited_by from app.hub_members where hub_id = ${hub.id} and user_id = ${b}`;
    expect(row.invited_by).toBe(a);
  });

  it("mã sai, sai dạng, hết hạn, thu hồi, Hub đã xóa: cùng một câu trả lời", async () => {
    const [hub, gone] = [await newHub(), await newHub()];
    const [expired, revoked, ofGone] = [await newInvite(a, hub), await newInvite(a, hub), await newInvite(a, gone)];
    await admin`update app.hub_invites set expires_at = now() where id = ${expired.id}`;
    await ok(a, "DELETE", `/hubs/${hub.id}/invites/${revoked.id}`);
    await ok(a, "POST", `/hubs/${gone.id}/leave`);
    const answers = [];
    for (const path of ["/hubs/join", "/hubs/join/preview"]) {
      for (const code of ["a".repeat(26), "không phải mã", "", expired.code, revoked.code, ofGone.code]) {
        answers.push(await call(b, "POST", path, { code }));
      }
    }
    expect(answers[0]).toMatchObject({ status: 404, error: { code: "INVITE_INVALID" } });
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect((await ok(a, "GET", `/hubs/${hub.id}/invites`))).toEqual([]);
  });

  it("người đã rời vào lại được trên đúng dòng cũ; người bị xóa nhận câu riêng", async () => {
    const hub = await hubOf(a, b, c);
    const invite = await newInvite(a, hub);
    await ok(b, "POST", `/hubs/${hub.id}/leave`);
    await setRemoved(hub, c);
    expect((await join(b, invite)).memberCount).toBe(2);
    for (const path of ["/hubs/join", "/hubs/join/preview"]) {
      expect(await call(c, "POST", path, { code: invite.code })).toMatchObject({ status: 403, error: { code: "HUB_REMOVED" } });
    }
    const members: MemberDTO[] = await ok(a, "GET", `/hubs/${hub.id}/members`);
    expect(members.map(({ name, status, leftAt }) => [name, status, leftAt === null])).toEqual([
      ["An", "active", true], ["Bình", "active", true], ["Chi", "removed", false]]);
    // Lời mời đã thu hồi thì người bị xóa cũng chỉ nhận câu chung.
    await ok(a, "DELETE", `/hubs/${hub.id}/invites/${invite.id}`);
    expect(await call(c, "POST", "/hubs/join", { code: invite.code })).toMatchObject({ status: 404, error: { code: "INVITE_INVALID" } });
  });

  it("thu hồi hai lần không lỗi và chỉ ghi một lần; không thu hồi được qua Hub khác", async () => {
    const [hub, other] = [await newHub(), await newHub()];
    const invite = await newInvite(a, hub);
    expect(await call(a, "DELETE", `/hubs/${other.id}/invites/${invite.id}`)).toMatchObject(NOT_FOUND);
    for (let i = 0; i < 2; i++) await ok(a, "DELETE", `/hubs/${hub.id}/invites/${invite.id}`);
    expect((await actions(hub)).filter((action) => action === "invite_revoked")).toHaveLength(1);
  });

  it("tối đa 20 lời mời còn hạn, tính cả khi hai người cùng tạo; hết hạn hay thu hồi thì nhường chỗ", async () => {
    const hub = await hubOf(a, b);
    for (let i = 0; i < 18; i++) await newInvite(a, hub);
    const made = await race(hub, [a, b].map((user) => () => call(user, "POST", `/hubs/${hub.id}/invites`, {})));
    expect(made.map(({ status, error }) => error?.code ?? status).sort()).toEqual([200, "INVITE_LIMIT"]);
    const [{ id }] = await ok(a, "GET", `/hubs/${hub.id}/invites`);
    await ok(a, "DELETE", `/hubs/${hub.id}/invites/${id}`);
    await newInvite(b, hub);
  });
});

describe("giới hạn số người và số Hub", () => {
  it("còn một chỗ mà hai người cùng vào: đúng một người vào được", async () => {
    const hub = await newHub();
    const invite = await newInvite(a, hub);
    const fillers = await createProfiles(Array.from({ length: 48 }, (_, i) => `N${i}`));
    await admin`insert into app.hub_members (hub_id, user_id) select ${hub.id}, unnest(${fillers}::uuid[])`;
    const answers = await race(hub, [b, c].map((user) => () => call(user, "POST", "/hubs/join", { code: invite.code })));
    expect(answers.map(({ status, error }) => error?.code ?? status).sort()).toEqual([200, "HUB_FULL"]);
    expect((await ok(a, "GET", `/hubs/${hub.id}`)).memberCount).toBe(50);
  });

  it("tối đa 50 Hub mỗi người, kể cả khi vào hai Hub cùng lúc; Hub đã xóa không tính", async () => {
    const [x] = await createProfiles(["X"]);
    await admin`
      with made as (insert into app.hubs (name, color, created_by) select 'Đầy', 'hub', ${a} from generate_series(1, 49) returning id)
      insert into app.hub_members (hub_id, user_id) select id, ${x} from made`;
    const [one, two] = [await newHub(), await newHub()];
    const codes = [(await newInvite(a, one)).code, (await newInvite(a, two)).code];
    // Ba lệnh không chung Hub nào, nên chỉ có khóa theo người buộc chúng xếp hàng. Bỏ khóa đó thì `queued` báo lỗi.
    const answers = await queued((tx) => tx`select pg_advisory_xact_lock(hashtextextended('hub_quota:' || ${x}, 0))`, [
      ...codes.map((code) => () => call(x, "POST", "/hubs/join", { code })),
      () => call(x, "POST", "/hubs", { name: "x", color: "hub" }),
    ]);
    expect(answers.map(({ status, error }) => error?.code ?? status)).toEqual([200, "HUB_LIMIT", "HUB_LIMIT"]);
    const first = (await ok(x, "GET", "/hubs")).items.find((hub: HubDTO) => hub.name === "Đầy"); // chỉ có một mình X
    await ok(x, "POST", `/hubs/${first.id}/leave`);
    await newHub(x);
    expect(await call(x, "POST", `/hubs/${first.id}/restore`)).toMatchObject({ status: 409, error: { code: "HUB_LIMIT" } });
  }, 20_000);
});

describe("rời và khôi phục", () => {
  it("người cuối cùng rời: Hub vào thùng rác 30 ngày, có job dọn; chỉ người đó thấy và khôi phục được", async () => {
    const hub = await hubOf(a, b);
    await ok(a, "POST", `/hubs/${hub.id}/leave`);
    const [alive] = await admin`select deleted_at from app.hubs where id = ${hub.id}`;
    expect(alive.deleted_at).toBeNull();
    await ok(b, "POST", `/hubs/${hub.id}/leave`);
    expect((await actions(hub)).slice(-2)).toEqual(["member_left", "hub_deleted"]);

    const listed = async (user: string) => (await ok(user, "GET", "/hubs")).deleted.filter(({ id }: HubDTO) => id === hub.id);
    const [row] = await listed(b);
    expect(row).toMatchObject({ name: "Nhóm", color: "hub", reason: "last_member_left" });
    expect(inHours(row.purgeAfter)).toBe(30 * 24);
    expect([await listed(a), await listed(d)]).toEqual([[], []]);
    const jobs = await admin`select payload, round(extract(epoch from run_at - now()) / 86400)::int as days from app.jobs where job_type = 'purge_hub' and payload ->> 'hubId' = ${hub.id}`;
    expect([...jobs]).toEqual([{ payload: { hubId: hub.id }, days: 30 }]);

    for (const user of [a, d]) expect(await call(user, "POST", `/hubs/${hub.id}/restore`)).toMatchObject(NOT_FOUND);
    expect(await call(b, "GET", `/hubs/${hub.id}`)).toMatchObject(NOT_FOUND);
    expect(await ok(b, "POST", `/hubs/${hub.id}/restore`)).toMatchObject({ id: hub.id, memberCount: 1 });
    expect(await listed(b)).toEqual([]);
    expect(await call(b, "POST", `/hubs/${hub.id}/restore`)).toMatchObject(NOT_FOUND);
    // Xóa lần nữa thì có job mới, dù job cũ vẫn còn.
    await admin`update app.jobs set dedup_key = dedup_key || ':cũ' where payload ->> 'hubId' = ${hub.id}`;
    await ok(b, "POST", `/hubs/${hub.id}/leave`);
    expect(await admin`select 1 from app.jobs where payload ->> 'hubId' = ${hub.id}`).toHaveLength(2);
  });

  it("quá 30 ngày thì không khôi phục được; Hub bị xóa bằng biểu quyết thì không khôi phục bằng lệnh này", async () => {
    const [late, voted] = [await newHub(), await newHub()];
    await ok(a, "POST", `/hubs/${late.id}/leave`);
    await admin`update app.hubs set purge_after = now() where id = ${late.id}`;
    await admin`update app.hubs set deleted_at = now(), deleted_by = ${a}, delete_reason = 'vote', purge_after = now() + interval '30 days' where id = ${voted.id}`;
    for (const hub of [late, voted]) expect(await call(a, "POST", `/hubs/${hub.id}/restore`)).toMatchObject(NOT_FOUND);
    const { deleted } = await ok(a, "GET", "/hubs");
    expect(deleted.map(({ id }: HubDTO) => id)).not.toContain(late.id);
    expect(deleted).toContainEqual(expect.objectContaining({ id: voted.id, reason: "vote" }));
  });

  it("hai người cuối cùng rời cùng lúc: cả hai rời được, Hub vào thùng rác đúng một lần", async () => {
    const hub = await hubOf(a, b);
    const answers = await race(hub, [a, b].map((user) => () => leave(user, hub)));
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    const [row] = await admin`select delete_reason, deleted_by from app.hubs where id = ${hub.id}`;
    expect(row.delete_reason).toBe("last_member_left");
    expect((await actions(hub)).filter((action) => action === "hub_deleted")).toHaveLength(1);
    expect((await ok(row.deleted_by, "POST", `/hubs/${hub.id}/restore`)).memberCount).toBe(1);
  });

  it("người cuối cùng rời trước, người khác vào ngay sau: Hub đã xóa và mã hỏng", async () => {
    const hub = await newHub();
    const invite = await newInvite(a, hub);
    const answers = await race(hub, [() => leave(a, hub), () => call(b, "POST", "/hubs/join", { code: invite.code })]);
    expect(answers.map(({ status, error }) => error?.code ?? status)).toEqual([200, "INVITE_INVALID"]);
    expect(await state(hub)).toEqual({ deleted: true, active: [] });
  });

  it("người khác vào trước, người cuối cùng rời ngay sau: Hub còn sống với người mới", async () => {
    const hub = await newHub();
    const invite = await newInvite(a, hub);
    const answers = await race(hub, [() => call(b, "POST", "/hubs/join", { code: invite.code }), () => leave(a, hub)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(await state(hub)).toEqual({ deleted: false, active: [b] });
  });

  it("khôi phục rồi thì mã mời cũ vẫn hỏng", async () => {
    const hub = await newHub();
    const invite = await newInvite(a, hub);
    await ok(a, "POST", `/hubs/${hub.id}/leave`);
    await ok(a, "POST", `/hubs/${hub.id}/restore`);
    expect(await ok(a, "GET", `/hubs/${hub.id}/invites`)).toEqual([]);
    for (const path of ["/hubs/join", "/hubs/join/preview"]) {
      expect(await call(b, "POST", path, { code: invite.code })).toMatchObject({ status: 404, error: { code: "INVITE_INVALID" } });
    }
  });

  it("hai người rời đúng lúc Hub được khôi phục bằng biểu quyết: không bao giờ còn sống mà không có ai", async () => {
    const vote = (user: string, hub: { id: string }, action: string) =>
      withActor(user, async (tx) => (await tx`select app.open_vote(${hub.id}, ${action}, null) as id`)[0].id as string);
    const yes = (user: string, id: string) => withActor(user, async (tx) => void (await tx`select app.cast_ballot(${id}, 'yes')`));
    for (let i = 0; i < 8; i++) {
      const hub = await hubOf(a, b);
      await yes(b, await vote(a, hub, "delete_hub"));
      const restore = await vote(a, hub, "restore_hub");
      // Hai lệnh rời rơi vào trước, giữa hoặc sau lúc khôi phục, tùy lượt. Luôn phải đúng dù rơi vào đâu.
      const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
      const [, ...left] = await Promise.all([yes(b, restore), pause(i).then(() => leave(a, hub)), pause(i).then(() => leave(b, hub))]);
      const gone = [a, b].filter((_, n) => left[n].status === 200);
      expect(await state(hub)).toEqual({ deleted: gone.length === 2, active: [a, b].filter((user) => !gone.includes(user)).sort() });
      for (const user of [a, b]) if (!gone.includes(user)) await ok(user, "POST", `/hubs/${hub.id}/leave`);
      expect(await state(hub)).toEqual({ deleted: true, active: [] });
    }
  }, 20_000);

  it("sửa tên đúng lúc mình vừa mất quyền thì bị từ chối", async () => {
    const hub = await hubOf(a, b);
    const [answer] = await queued(
      (tx) => tx`select 1 from app.hubs where id = ${hub.id} for update`,
      [() => call(b, "PATCH", `/hubs/${hub.id}`, { name: "Trộm" }, { version: 1 })],
      (tx) => tx`update app.hub_members set status = 'removed', left_at = now() where hub_id = ${hub.id} and user_id = ${b}`,
    );
    expect(answer).toMatchObject(NOT_FOUND);
    expect((await ok(a, "GET", `/hubs/${hub.id}`)).name).toBe("Nhóm");
  });
});

describe("đồng bộ", () => {
  it("mỗi lệnh tăng sync_rev đúng một lần cho mọi người liên quan, kể cả người vừa rời, và không cho ai khác", async () => {
    const users = [a, b, c, d];
    let hub!: HubDTO, invite!: InviteDTO;
    expect(await bumps(users, async () => (hub = await newHub(a)))).toEqual([1, 0, 0, 0]);
    expect(await bumps(users, async () => (invite = await newInvite(a, hub)))).toEqual([1, 0, 0, 0]);
    expect(await bumps(users, () => join(b, invite))).toEqual([1, 1, 0, 0]);
    expect(await bumps(users, () => join(c, invite))).toEqual([1, 1, 1, 0]);
    expect(await bumps(users, () => ok(b, "PATCH", `/hubs/${hub.id}`, { name: "Khác" }, { version: 1 }))).toEqual([1, 1, 1, 0]);
    expect(await bumps(users, () => ok(c, "DELETE", `/hubs/${hub.id}/invites/${invite.id}`))).toEqual([1, 1, 1, 0]);
    expect(await bumps(users, () => leave(c, hub))).toEqual([1, 1, 1, 0]);
    expect(await bumps(users, () => leave(b, hub))).toEqual([1, 1, 0, 0]);
    expect(await bumps(users, () => leave(a, hub))).toEqual([1, 0, 0, 0]);
    expect(await bumps(users, () => ok(a, "POST", `/hubs/${hub.id}/restore`))).toEqual([1, 0, 0, 0]);
    expect(await bumps(users, () => call(b, "PATCH", `/hubs/${hub.id}`, { name: "x" }, { version: 3 }))).toEqual([0, 0, 0, 0]);
  });

  it("gửi tín hiệu vào kênh của từng người, chỉ có số phiên bản", async () => {
    const hub = await hubOf(a, b);
    await newInvite(a, hub);
    for (const user of [a, b]) {
      const [{ rev }] = await admin`select sync_rev::int as rev from app.user_state where user_id = ${user}`;
      const [message] = await admin`
        select event, private, payload - 'id' as payload from realtime.messages where topic = ${`user:${user}`} order by inserted_at desc limit 1`;
      expect(message).toEqual({ event: "sync", private: true, payload: { sync_rev: rev } });
    }
  });

  // Năm lệnh là hết số kết nối của withActor. Mỗi vòng cả năm cùng kẹt sau user_state của một người khác nhau rồi được thả,
  // nên hai Hub chung thành viên phải tranh nhau user_state. Test này cho thấy các cặp lệnh ở đây không deadlock tại bốn
  // điểm đó; nó không chứng minh cho mọi thứ tự. Điều đó dựa vào quy tắc khóa ở đầu 0008_hubs.sql.
  it("năm lệnh chồng nhau trên hai Hub chung thành viên không deadlock", async () => {
    const [one, two] = [await hubOf(a, b, c, d), await hubOf(d, c, b, a)];
    const { code } = await newInvite(d, two);
    for (const [round, held] of [a, b, c, d].entries()) {
      const answers = await queued((tx) => tx`select 1 from app.user_state where user_id = ${held} for update`, [
        () => call(a, "PATCH", `/hubs/${one.id}`, { name: `Tên ${round}` }, { version: 1 + round }),
        () => call(b, "POST", `/hubs/${two.id}/invites`, { days: 1 }),
        () => (round % 2 ? call(c, "POST", "/hubs/join", { code }) : leave(c, two)),
        () => call(held, "POST", "/notifications/read", {}),
        () => withActor(held, (tx) => createTask(tx, { title: "Riêng" })).then(() => ({ status: 200, data: null, error: undefined })),
      ]);
      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    }
  }, 30_000);
});

describe("xóa hẳn", () => {
  it("xóa dòng hubs thì mọi thứ của Hub mất theo, thông báo ở lại và mất liên kết", async () => {
    const hub = await hubOf(a, b);
    await admin`delete from app.hubs where id = ${hub.id}`;
    const [left] = await admin`
      select (select count(*) from app.hub_members where hub_id = ${hub.id})::int as members,
        (select count(*) from app.hub_invites where hub_id = ${hub.id})::int as invites,
        (select count(*) from app.activity_logs where hub_id = ${hub.id})::int as logs`;
    expect(left).toEqual({ members: 0, invites: 0, logs: 0 });
    const kept = await admin`select data from app.notifications where user_id = ${a} and hub_id is null`;
    expect(kept.length).toBeGreaterThan(0);
  });
});
