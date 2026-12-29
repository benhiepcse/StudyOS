import { AsyncLocalStorage } from "node:async_hooks";
import { RealtimeClient } from "@supabase/realtime-js";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as stateRoute from "@/app/api/v1/sync/state/route";
import * as tokenRoute from "@/app/api/v1/sync/token/route";
import { createTask } from "@/modules/tasks/service";
import { withActor } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import { startSync } from "@/shared/sync/client";
import { admin, cleanup, createUser, sessionCookies } from "./helpers";

// Đồng bộ nhiều thiết bị, qua dịch vụ Realtime và Auth thật ở máy này.

const { jar } = vi.hoisted(() => ({ jar: { current: undefined as AsyncLocalStorage<Map<string, string>> | undefined } }));
jar.current = new AsyncLocalStorage();
vi.mock("next/headers", () => ({
  cookies: async () => {
    const cookies = jar.current!.getStore()!;
    return {
      getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string) => void cookies.set(name, value),
    };
  },
  headers: async () => new Headers(),
}));

type User = Awaited<ReturnType<typeof createUser>> & { cookies: Map<string, string> };
const newUser = async (): Promise<User> => {
  const user = await createUser();
  return { ...user, cookies: await sessionCookies(user) };
};
let a: User;
let b: User;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));

const HANDLERS: Record<string, typeof stateRoute.GET> = { "/sync/state": stateRoute.GET, "/sync/token": tokenRoute.GET };
async function request(cookies: Map<string, string>, path: string) {
  const response = await jar.current!.run(cookies, () =>
    HANDLERS[path](new Request(`http://studyos.test/api/v1${path}`), { params: Promise.resolve({}) }));
  return { status: response.status, headers: response.headers, body: await response.json() };
}
const revOf = async (user: User) => (await request(user.cookies, "/sync/state")).body.data.syncRev as number;
const change = (user: User) => withActor(user.id, (tx) => createTask(tx, { title: "Đọc bài" }));

/** Một máy của người dùng. `calls` ghi lại các API nó gọi. */
async function device(user: User, { userId = user.id, rev }: { userId?: string; rev?: number } = {}) {
  const calls: string[] = [];
  const [onChange, onOtherPerson] = [vi.fn(), vi.fn()];
  stops.push(startSync({
    userId, rev: rev ?? (await revOf(user)), onChange, onOtherPerson,
    get: async <T>(path: string) => {
      calls.push(path);
      const { status, body } = await request(user.cookies, path);
      if (status !== 200) throw new ApiError(body.error.code, status);
      return body.data as T;
    },
  }));
  return { calls, onChange, onOtherPerson };
}
/** Kênh đã mở khi máy đọc số phiên bản lần đầu. */
const connected = (one: { calls: string[] }) => vi.waitFor(() => expect(one.calls).toContain("/sync/state"), 4000);

describe("API đồng bộ", () => {
  it("trả số phiên bản của chính người gọi, tăng sau mỗi lệnh ghi", async () => {
    const [before, other] = [await revOf(a), await revOf(b)];
    await change(a);
    expect([await revOf(a), await revOf(b)]).toEqual([before + 1, other]);
  });

  it("chỉ trả access token còn hạn, không cho lưu đệm; chưa đăng nhập thì 401", async () => {
    const { status, headers, body } = await request(a.cookies, "/sync/token");
    expect([status, headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(Object.keys(body.data).sort()).toEqual(["accessToken", "expiresAt"]);
    const claims = JSON.parse(Buffer.from(body.data.accessToken.split(".")[1], "base64url").toString());
    expect([claims.sub, claims.exp]).toEqual([a.id, body.data.expiresAt]);
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000 + 60);
    for (const path of Object.keys(HANDLERS)) expect((await request(new Map(), path)).status).toBe(401);
  });

  it("phiên khôi phục mật khẩu không được cấp token, dù còn trong giờ hay không", async () => {
    const user = await newUser();
    const { session_id } = JSON.parse(Buffer.from(user.accessToken.split(".")[1], "base64url").toString());
    // Đổi cách đăng nhập của phiên thành "recovery" rồi xin token mới, để có đúng loại phiên mà liên kết trong thư tạo ra.
    await admin`update auth.mfa_amr_claims set authentication_method = 'recovery' where session_id = ${session_id}`;
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: process.env.SUPABASE_SECRET_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: user.refreshToken }),
    });
    const { access_token, refresh_token } = await response.json();
    const cookies = await sessionCookies({ accessToken: access_token, refreshToken: refresh_token });
    const { status, body } = await request(cookies, "/sync/token");
    expect([status, body.data]).toEqual([403, undefined]);
    expect((await request(cookies, "/sync/state")).status).toBe(200);
  });
});

describe("kênh đồng bộ", () => {
  // Realtime chỉ bắt đầu nghe database khi có người đầu tiên vào kênh; tín hiệu gửi trước khi nó sẵn sàng mất hẳn. Trong app
  // thì lần đọc lại mỗi 60 giây bù cho việc này. Ở đây gửi thử tới khi có một tín hiệu đi trọn đường.
  beforeAll(async () => {
    const one = await device(a);
    await vi.waitFor(async () => {
      await change(a);
      await new Promise((done) => setTimeout(done, 300));
      expect(one.onChange).toHaveBeenCalled();
    }, 25_000);
  }, 30_000);

  it("máy thứ hai của cùng người được báo, máy của người khác thì không", async () => {
    const [one, two, other] = await Promise.all([device(a), device(a), device(b)]);
    await Promise.all([one, two, other].map(connected));
    await change(a);
    await vi.waitFor(() => {
      expect(one.onChange).toHaveBeenCalledTimes(1);
      expect(two.onChange).toHaveBeenCalledTimes(1);
    }, 3000);
    expect(other.onChange).not.toHaveBeenCalled();
  });

  it("thay đổi xảy ra giữa lúc dựng trang và lúc mở kênh không bị bỏ sót", async () => {
    const rev = await revOf(a);
    await change(a);
    const one = await device(a, { rev });
    await vi.waitFor(() => expect(one.onChange).toHaveBeenCalledTimes(1), 4000);
  });

  it("lệnh ghi bị hoàn tác không báo gì", async () => {
    const one = await device(a);
    await connected(one);
    const reads = one.calls.length;
    await withActor(a.id, async (tx) => {
      await createTask(tx, { title: "Hoàn tác" });
      throw new Error("hỏng");
    }).catch(() => {});
    await new Promise((done) => setTimeout(done, 1000));
    expect(one.calls.length).toBe(reads);
    expect(one.onChange).not.toHaveBeenCalled();
  });

  /** Vào thẳng một kênh, không qua code của app, như một người cố nghe trộm. */
  async function join(user: User, topic: string, isPrivate = true) {
    const socket = new RealtimeClient(`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/^http/, "ws")}/realtime/v1`, {
      params: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      accessToken: async () => user.accessToken,
    });
    stops.push(() => void socket.disconnect());
    await socket.setAuth();
    const heard = vi.fn();
    const channel = socket.channel(topic, { config: { private: isPrivate, broadcast: { ack: true } } });
    channel.on("broadcast", { event: "sync" }, heard);
    const status = await new Promise<string>((done) => channel.subscribe(done));
    return { channel, status, heard };
  }

  it("B không vào được kênh của A, và không nghe được qua kênh công khai cùng tên", async () => {
    expect((await join(b, `user:${a.id}`)).status).toBe("CHANNEL_ERROR");
    expect((await join(a, `user:${a.id}`)).status).toBe("SUBSCRIBED");
    const open = await join(b, `user:${a.id}`, false);
    expect(open.status).toBe("SUBSCRIBED");
    const one = await device(a);
    await connected(one);
    await change(a);
    await vi.waitFor(() => expect(one.onChange).toHaveBeenCalled(), 3000);
    expect(open.heard).not.toHaveBeenCalled();
  }, 20_000); // Realtime chờ khoảng 5 giây rồi mới trả lời lần vào kênh bị từ chối

  it("trình duyệt không phát được tín hiệu, kể cả vào kênh của mình", async () => {
    const one = await device(a);
    await connected(one);
    const reads = one.calls.length;
    const { channel, status } = await join(a, `user:${a.id}`);
    expect(status).toBe("SUBSCRIBED");
    await channel.send({ type: "broadcast", event: "sync", payload: { sync_rev: 999_999 } });
    // Phát từ một kênh công khai cùng tên cũng không lọt vào kênh riêng.
    const open = await join(b, `user:${a.id}`, false);
    expect(open.status).toBe("SUBSCRIBED");
    await open.channel.send({ type: "broadcast", event: "sync", payload: { sync_rev: 999_999 } });
    await new Promise((done) => setTimeout(done, 800));
    expect(one.calls.length).toBe(reads);
  }, 20_000);

  it("policy chỉ cho đọc tín hiệu ở đúng kênh của mình, không cho xem ai đang có mặt", async () => {
    const policies = await admin`
      select policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname = 'realtime' and tablename = 'messages'`;
    expect(policies).toHaveLength(1);
    // Postgres bỏ tên schema khi schema đó nằm trong search_path của kết nối.
    expect(policies[0]).toMatchObject({ policyname: "sync_own_channel", cmd: "SELECT", roles: "{authenticated}", with_check: null });
    expect(policies[0].qual.replace(/\s+/g, " ").replace("SELECT uid()", "SELECT auth.uid()")).toBe(
      "((extension = 'broadcast'::text) AND (( SELECT realtime.topic() AS topic) = ('user:'::text || ( SELECT auth.uid() AS uid))))",
    );
  });

  // Hai lần báo cách nhau ít nhất 1,5 giây (GAP_MS), nên mỗi thay đổi ở đây gồm cả phần chờ đó.
  it("báo trong 3 giây với ít nhất 19 trên 20 thay đổi", async () => {
    const one = await device(a);
    await connected(one);
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const count = one.onChange.mock.calls.length;
      const start = performance.now();
      await change(a);
      await vi.waitFor(() => expect(one.onChange.mock.calls.length).toBeGreaterThan(count), { timeout: 5000, interval: 5 });
      times.push(performance.now() - start);
    }
    times.sort((x, y) => x - y);
    console.log(`Đồng bộ ở máy này, từ lúc bắt đầu lưu đến lúc máy kia được báo: p50 ${Math.round(times[9])} ms, p95 ${Math.round(times[18])} ms`);
    expect(times[18]).toBeLessThan(3000);
  }, 60_000);
});
