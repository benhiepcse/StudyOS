import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as readRoute from "@/app/api/v1/notifications/read/route";
import * as listRoute from "@/app/api/v1/notifications/route";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import type { NotificationPage } from "@/modules/notifications/service";
import { withActor } from "@/shared/db/client";
import { admin, cleanup, createProfiles } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

afterAll(cleanup);

async function send(user: string, request: Request) {
  const handler = request.method === "GET" ? listRoute.GET : readRoute.POST;
  const response = await actor.run(user, () => handler(request, {}));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}
const list = async (user: string, query = ""): Promise<NotificationPage> =>
  (await send(user, new Request(`http://studyos.test/api/v1/notifications${query}`))).data;
const read = (user: string, body: object) =>
  send(user, new Request("http://studyos.test/api/v1/notifications/read", {
    method: "POST", headers: { "idempotency-key": randomUUID() }, body: JSON.stringify(body),
  }));
const revOf = async (user: string) =>
  (await admin`select sync_rev::int as rev from app.user_state where user_id = ${user}`)[0].rev;

/** Hub mới do `first` tạo. Trả mã Hub và lệnh cho người khác vào. */
async function hubOf(first: string, name: string) {
  const [id, invite] = await withActor(first, async (tx) => {
    const hub = await createHub(tx, { name, color: "hub" });
    return [hub.id, await createInvite(tx, hub.id, 7)] as const;
  });
  const { code } = await withCode(first, id, invite);
  return { id, join: (user: string) => withActor(user, (tx) => joinHub(tx, code!)), leave: (user: string) => withActor(user, (tx) => leaveHub(tx, id)) };
}

let [a, b, c]: string[] = [];
beforeAll(async () => {
  [a, b, c] = await createProfiles(["An", "Bình", "Chi"]);
});

describe("thông báo", () => {
  it("có người vào thì báo mọi thành viên khác, không báo chính người vào; vào lại sau khi rời thì báo lần nữa", async () => {
    const hub = await hubOf(a, "Đồ án");
    await hub.join(b);
    await hub.join(c);
    const forA = await list(a);
    expect(forA).toMatchObject({ unread: 2, nextCursor: null });
    expect(forA.items.map((item) => item.data.personName)).toEqual(["Chi", "Bình"]);
    expect(forA.items[0]).toEqual({
      id: expect.any(String), kind: "member_joined", hubId: hub.id, data: { hubName: "Đồ án", personName: "Chi" },
      readAt: null, createdAt: expect.any(String),
    });
    expect((await list(b)).items.map((item) => item.data.personName)).toEqual(["Chi"]);
    expect(await list(c)).toEqual({ items: [], nextCursor: null, unread: 0 });
    await hub.leave(c);
    await hub.join(c);
    expect((await list(a)).unread).toBe(3);
  });

  it("đánh dấu đã đọc: theo mã, hoặc tất cả; không đụng của người khác; đọc lại không đổi giờ đọc", async () => {
    const [x, y] = await createProfiles(["X", "Y"]);
    const hub = await hubOf(x, "Nhóm");
    await hub.join(y);
    await hub.join(c);
    const { items: [newest] } = await list(x);
    const [ofY] = (await list(y)).items;
    expect(await read(x, { ids: [newest.id, ofY.id] })).toMatchObject({ status: 200, data: { unread: 1 } });
    expect((await list(y)).unread).toBe(1);
    const readAt = (await list(x)).items[0].readAt;
    expect(readAt).not.toBeNull();
    const rev = await revOf(x);
    expect((await read(x, {})).data).toEqual({ unread: 0 });
    expect(await revOf(x)).toBe(rev + 1); // chuông ở máy khác cũng phải đổi
    expect((await list(x)).items[0].readAt).toBe(readAt);
    expect((await read(x, { ids: ["x"] })).status).toBe(422);
  });

  it("người đã rời: thông báo cũ chỉ còn tên Hub, không có link; Hub đã xóa cũng vậy", async () => {
    const [x, y] = await createProfiles(["X", "Y"]);
    const hub = await hubOf(x, "Nhóm cũ");
    await hub.join(y);
    await hub.join(c);
    for (const user of [y, x]) {
      expect((await list(user)).items[0]).toMatchObject({ hubId: hub.id, data: { personName: "Chi" } });
      await hub.leave(user);
      expect((await list(user)).items[0]).toMatchObject({ hubId: null });
      expect((await list(user)).items[0].data).toEqual({ hubName: "Nhóm cũ" });
    }
    await admin`delete from app.hubs where id = ${hub.id}`;
    expect((await list(x)).items[0].data).toEqual({ hubName: "Nhóm cũ" });
  });

  it("chia trang 30, không sót và không lặp dù trùng giờ", async () => {
    const [x] = await createProfiles(["X"]);
    const hub = await hubOf(x, "Nhóm");
    await admin`select app.hub_notify(${hub.id}, null, 'vote_opened', '{}', 'thử:' || n) from generate_series(1, 35) n`;
    await admin`select app.hub_notify(${hub.id}, null, 'vote_opened', '{}', 'thử:1')`; // trùng khóa
    const first = await list(x);
    const second = await list(x, `?cursor=${first.nextCursor}`);
    expect([first.items.length, second.items.length, first.unread, second.nextCursor]).toEqual([30, 5, 35, null]);
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(35);
    expect((await list(x, `?cursor=${randomUUID()}`)).items).toEqual([]);
  });
});
