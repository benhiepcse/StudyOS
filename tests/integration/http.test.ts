import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "@/shared/http/client";
import { ApiError } from "@/shared/http/errors";
import { type RouteHandler, route } from "@/shared/http/route";
import { admin, cleanup, createUser, sessionCookies } from "./helpers";

type SetCookie = { name: string; value: string; options: Record<string, unknown> };
type Jar = { cookies: Map<string, string>; written: SetCookie[] };

// next/headers chỉ chạy bên trong Next. Bản thay này chỉ chuyển cookie của từng yêu cầu;
// việc xác thực phiên vẫn do dịch vụ Auth thật làm.
const requestJar = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<Jar>();
});
vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = requestJar.getStore();
    if (!jar) throw new Error("cookies() gọi ngoài một yêu cầu");
    return {
      getAll: () => [...jar.cookies].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string, options: Record<string, unknown>) => {
        jar.written.push({ name, value, options });
      },
    };
  },
}));

const ORIGIN = "http://studyos.test";
type User = { id: string; accessToken: string; refreshToken: string; cookies: Map<string, string> };
let a: User;
let b: User;

const signedInUser = async (): Promise<User> => {
  const user = await createUser();
  return { ...user, cookies: await sessionCookies(user) };
};

beforeAll(async () => {
  [a, b] = await Promise.all([signedInUser(), signedInUser()]);
  await admin.begin(async (tx) => {
    await tx`drop schema if exists http_test cascade`;
    await tx`create schema http_test`;
    await tx`
      create table http_test.notes (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null,
        title text not null,
        version bigint not null default 1
      )`;
    await tx`alter table http_test.notes enable row level security`;
    await tx`
      create policy own on http_test.notes to app_runtime
      using (user_id = (select app.actor_id())) with check (user_id = (select app.actor_id()))`;
    await tx`grant usage on schema http_test to app_runtime`;
    await tx`grant select, insert, update on http_test.notes to app_runtime`;
  });
});
afterAll(async () => {
  await admin`drop schema if exists http_test cascade`;
  await cleanup();
});

let errorLog: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  // Chỉ test nào chủ động gây lỗi 500 mới được để lại log, và phải tự xóa sau khi kiểm tra.
  const calls = errorLog.mock.calls.slice();
  errorLog.mockRestore();
  expect(calls).toEqual([]);
});

const titleInput = z.object({ title: z.string().min(1).max(80) });

const createNote = route({
  write: true,
  input: titleInput,
  run: async ({ userId, tx, input }) => {
    const [note] = await tx`
      insert into http_test.notes (user_id, title) values (${userId}, ${input.title}) returning id, title, version`;
    await tx`select pg_sleep(0.1)`; // giữ transaction mở để hai yêu cầu đồng thời thật sự chồng nhau
    return note;
  },
});
const updateNote = route({
  write: true,
  versioned: true,
  input: titleInput,
  run: async ({ tx, input, params, version }) => {
    const [note] = await tx`
      update http_test.notes set title = ${input.title}, version = version + 1
      where id = ${params.id} and version = ${version!} returning id, title, version`;
    if (note) return note;
    const [current] = await tx`select 1 from http_test.notes where id = ${params.id}`;
    throw current ? new ApiError("VERSION_CONFLICT", 409) : new ApiError("NOT_FOUND", 404);
  },
});
const readNote = route({
  run: async ({ tx, params }) => {
    const [note] = await tx`select id, title, version from http_test.notes where id = ${params.id}`;
    if (!note) throw new ApiError("NOT_FOUND", 404);
    return note;
  },
});

type CallOptions = {
  user?: User | { cookies: Map<string, string> } | null;
  method?: string;
  path?: string;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string | undefined>;
  params?: Record<string, string>;
};

/** Next truyền `params: undefined`, không phải `{}`, cho route không có đoạn động như /api/v1/tasks. */
const nextContext = (params?: Record<string, string>) => ({ params: params && Promise.resolve(params) });

/** Gọi handler như Next gọi. Mặc định là một lệnh ghi hợp lệ của A, từ đúng trang của ứng dụng. */
async function call(handler: RouteHandler, options: CallOptions = {}) {
  const { user = a, method = "POST", path = "/api/v1/notes", params } = options;
  const headers = new Headers();
  const defaults = { host: new URL(ORIGIN).host, origin: ORIGIN, "idempotency-key": randomUUID() };
  for (const [name, value] of Object.entries({ ...defaults, ...options.headers })) {
    if (value !== undefined) headers.set(name, value);
  }
  const body = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const jar: Jar = { cookies: user?.cookies ?? new Map(), written: [] };
  const request = new Request(`${ORIGIN}${path}`, { method, headers, body });
  const response = await requestJar.run(jar, () => handler(request, nextContext(params)));
  return { status: response.status, headers: response.headers, json: await response.json(), written: jar.written };
}

const notesOf = (user: User) => admin`select id, title from http_test.notes where user_id = ${user.id}`;
const titled = async (title: string) => (await admin`select 1 from http_test.notes where title = ${title}`).length;
const keyRows = async (key: string) =>
  (await admin`select 1 from app.idempotency_keys where op_id = ${key}`).length;
const newNote = async (title = `note-${randomUUID()}`) => (await call(createNote, { body: { title } })).json.data;
const REQUEST_ID = expect.stringMatching(/^[0-9a-f-]{36}$/);
const errorBody = (code: string, details?: unknown) => ({
  error: { code, message: expect.any(String), ...(details === undefined ? {} : { details }) },
  request_id: REQUEST_ID,
});

describe("phiên đăng nhập", () => {
  it("trả dữ liệu của người đang đăng nhập, version là số", async () => {
    const title = `note-${randomUUID()}`;
    const { status, json, headers } = await call(createNote, { body: { title } });
    expect(status).toBe(200);
    expect(json).toEqual({ data: { id: expect.any(String), title, version: 1 }, request_id: REQUEST_ID });
    expect(headers.get("cache-control")).toBe("no-store");
    expect((await notesOf(a)).map((n) => n.id)).toContain(json.data.id);
  });

  it("trang của người khác còn mở trong trình duyệt của A → 409, không đọc và không ghi gì", async () => {
    const title = `note-${randomUUID()}`, { id } = await newNote();
    const stale = { "x-person": b.id };
    expect(await call(createNote, { body: { title }, headers: stale })).toMatchObject({ status: 409, json: errorBody("OTHER_PERSON") });
    expect(await call(readNote, { method: "GET", params: { id }, headers: stale })).toMatchObject({ status: 409, json: errorBody("OTHER_PERSON") });
    expect(await titled(title)).toBe(0);
    expect((await call(createNote, { body: { title }, headers: { "x-person": a.id } })).status).toBe(200);
  });

  it("không có cookie → 401 và không ghi gì", async () => {
    const title = `note-${randomUUID()}`;
    const { status, json } = await call(createNote, { user: null, body: { title } });
    expect(status).toBe(401);
    expect(json).toEqual(errorBody("UNAUTHENTICATED"));
    expect(await titled(title)).toBe(0);
  });

  it("cookie tự chế mang mã người dùng khác → 401", async () => {
    const [name] = [...a.cookies.keys()][0].split(/\.\d+$/);
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const session = {
      access_token: `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: b.id, role: "authenticated", exp })}.${part("x")}`,
      refresh_token: "x",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: exp,
      user: { id: b.id },
    };
    const cookies = new Map([[name, `base64-${part(session)}`]]);
    expect((await call(createNote, { user: { cookies }, body: { title: "x" } })).status).toBe(401);
    expect((await call(createNote, { user: { cookies: new Map([[name, "rác"]]) }, body: { title: "x" } })).status).toBe(401);
  });

  it("phiên đã đăng xuất ở server → 401 dù token chưa hết hạn", async () => {
    const user = await signedInUser();
    expect((await call(createNote, { user, body: { title: "còn phiên" } })).status).toBe(200);
    await admin`delete from auth.sessions where user_id = ${user.id}`;
    expect((await call(createNote, { user, body: { title: "hết phiên" } })).status).toBe(401);
  });

  it("token hết hạn thì tự làm mới và ghi lại cookie HttpOnly", async () => {
    const user = await signedInUser();
    const names = [...user.cookies.keys()].sort();
    const name = names[0].replace(/\.\d+$/, "");
    const encoded = names.map((n) => user.cookies.get(n)).join("").replace(/^base64-/, "");
    const session = JSON.parse(Buffer.from(encoded, "base64url").toString());
    const expired = Buffer.from(JSON.stringify({ ...session, expires_at: 1 })).toString("base64url");
    const { status, written } = await call(createNote, {
      user: { cookies: new Map([[name, `base64-${expired}`]]) },
      body: { title: "làm mới" },
    });
    expect(status).toBe(200);
    const saved = written.filter((c) => c.value);
    expect(saved.length).toBeGreaterThan(0);
    for (const cookie of saved) expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });
});

describe("dịch vụ Auth hỏng", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("trả 500 chứ không phải 401, để người dùng không bị bắt đăng nhập lại", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
    const { status, json } = await call(createNote, { body: { title: "x" } });
    const logged = errorLog.mock.calls.length;
    errorLog.mockClear();
    expect({ status, json, logged }).toEqual({ status: 500, json: errorBody("INTERNAL"), logged: 1 });
  });

  it("Auth từ chối vì lý do lạ (như sai khóa công khai) → 401 và ghi log, không ghi token", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ message: `Invalid API key ${a.accessToken}` }, { status: 401 }));
    const { status } = await call(createNote, { body: { title: "x" } });
    const logged = errorLog.mock.calls.slice();
    errorLog.mockClear();
    expect(status).toBe(401);
    expect(logged).toEqual([["[auth] từ chối phiên: 401 AuthApiError"]]);
  });
});

describe("kiểm tra đầu vào", () => {
  it("sai đầu vào → 422 kèm tên trường, thông báo tiếng Việt", async () => {
    const { status, json } = await call(createNote, { body: { title: "" } });
    expect(status).toBe(422);
    expect(json).toEqual(errorBody("VALIDATION", { fields: { title: [expect.stringContaining("Quá nhỏ")] } }));
  });

  it("trường lồng nhau dùng đường dẫn đầy đủ", async () => {
    const nested = route({ write: true, input: z.object({ items: z.array(titleInput) }), run: async () => null });
    const { json } = await call(nested, { body: { items: [{ title: "ok" }, {}] } });
    expect(Object.keys(json.error.details.fields)).toEqual(["items.1.title"]);
  });

  it.each([["thân không phải JSON", "{"], ["thân rỗng", ""]])("%s → 422", async (_, rawBody) => {
    const { status, json } = await call(createNote, { rawBody });
    expect(status).toBe(422);
    expect(json).toEqual(errorBody("VALIDATION", { fields: { _: [expect.any(String)] } }));
  });

  it("GET đọc đầu vào từ query, không cần Origin hay Idempotency-Key", async () => {
    const search = route({ input: z.object({ q: z.string() }), run: async ({ input }) => input });
    const headers = { origin: undefined, "idempotency-key": undefined };
    const found = await call(search, { method: "GET", path: "/api/v1/notes?q=to%C3%A1n", headers });
    expect(found).toMatchObject({ status: 200, json: { data: { q: "toán" } } });
    const missing = await call(search, { method: "GET", headers });
    expect(missing).toMatchObject({ status: 422, json: errorBody("VALIDATION", { fields: { q: [expect.any(String)] } }) });
  });

  it("ký tự NUL trong chữ → 422 kèm tên trường, vì Postgres không lưu được", async () => {
    const write = await call(createNote, { body: { title: "a\0b" } });
    expect(write).toMatchObject({ status: 422, json: errorBody("VALIDATION", { fields: { title: [expect.any(String)] } }) });
    const nested = route({ input: z.object({ items: z.array(titleInput), extra: z.record(z.string(), z.string()) }), run: async () => null });
    const { status, json } = await call(nested, { body: { items: [{ title: "ok" }, { title: "\0" }], extra: { "k\0": "v" } } });
    expect(status).toBe(422);
    expect(Object.keys(json.error.details.fields)).toEqual(["items.1.title", "extra.k\0"]);
    const search = route({ input: z.object({ q: z.string() }), run: async ({ tx, input }) => tx`select ${input.q}::text` });
    expect((await call(search, { method: "GET", path: "/api/v1/notes?q=%00" })).status).toBe(422);
  });

  it.each([undefined, "", "abc"])("Idempotency-Key %j → 422 và không ghi gì", async (key) => {
    const title = `note-${randomUUID()}`;
    const { status, json } = await call(createNote, { body: { title }, headers: { "idempotency-key": key } });
    expect(status).toBe(422);
    expect(json).toEqual(errorBody("VALIDATION", { fields: { "Idempotency-Key": [expect.any(String)] } }));
    expect(await titled(title)).toBe(0);
  });
});

describe("quyền và phiên bản", () => {
  it("bản ghi của người khác → 404, cả khi đọc lẫn khi sửa", async () => {
    const note = await newNote();
    const params = { id: note.id };
    const read = await call(readNote, { user: b, method: "GET", params });
    expect(read).toMatchObject({ status: 404, json: errorBody("NOT_FOUND") });
    const edit = await call(updateNote, { user: b, method: "PATCH", params, body: { title: "lấy" }, headers: { "if-match": '"1"' } });
    expect(edit).toMatchObject({ status: 404, json: errorBody("NOT_FOUND") });
    expect((await call(readNote, { method: "GET", params })).json.data).toEqual(note);
  });

  it.each(["abc", "1", "\0", `${randomUUID()}x`])("mã trong đường dẫn không phải UUID (%j) → 404", async (id) => {
    const read = await call(readNote, { method: "GET", params: { id } });
    expect(read).toMatchObject({ status: 404, json: errorBody("NOT_FOUND") });
    const edit = await call(updateNote, { method: "PATCH", params: { id }, body: { title: "x" }, headers: { "if-match": '"1"' } });
    expect(edit).toMatchObject({ status: 404, json: errorBody("NOT_FOUND") });
  });

  it("route có tham số không phải UUID khai báo schema riêng", async () => {
    const byDay = route({ params: z.object({ day: z.iso.date() }), run: async ({ params }) => params.day });
    expect(await call(byDay, { method: "GET", params: { day: "2026-12-23" } })).toMatchObject({ status: 200, json: { data: "2026-12-23" } });
    expect((await call(byDay, { method: "GET", params: { day: "hôm nay" } })).status).toBe(404);
    const bySlug = route({ params: z.object({ slug: z.string() }), run: async ({ tx, params }) => tx`select ${params.slug}::text` });
    expect((await call(bySlug, { method: "GET", params: { slug: "a\0" } })).status).toBe(404);
  });

  it.each([undefined, "1", 'W/"1"', '"0"', '"abc"', '"99999999999999999999"', "*"])("If-Match %j → 422", async (value) => {
    const { status, json } = await call(updateNote, {
      method: "PATCH",
      params: { id: randomUUID() },
      body: { title: "x" },
      headers: { "if-match": value },
    });
    expect(status).toBe(422);
    expect(json).toEqual(errorBody("VALIDATION", { fields: { "If-Match": [expect.any(String)] } }));
  });

  it("đúng phiên bản thì sửa được, phiên bản cũ → 409 VERSION_CONFLICT", async () => {
    const note = await newNote();
    const edit = (title: string) =>
      call(updateNote, { method: "PATCH", params: { id: note.id }, body: { title }, headers: { "if-match": '"1"' } });
    expect(await edit("mới")).toMatchObject({ status: 200, json: { data: { title: "mới", version: 2 } } });
    expect(await edit("đè")).toMatchObject({ status: 409, json: errorBody("VERSION_CONFLICT") });
    expect((await call(readNote, { method: "GET", params: { id: note.id } })).json.data.title).toBe("mới");
  });
});

describe("Idempotency-Key", () => {
  it("hai yêu cầu đồng thời cùng khóa → một bản ghi, hai phản hồi giống nhau", async () => {
    const title = `note-${randomUUID()}`;
    const send = { body: { title }, headers: { "idempotency-key": randomUUID() } };
    const [first, second] = await Promise.all([call(createNote, send), call(createNote, send)]);
    expect(await titled(title)).toBe(1);
    expect(first.status).toBe(200);
    expect(second.status).toBe(first.status);
    expect(second.json.data).toEqual(first.json.data);
  });

  it("gửi lại sau đó nhận kết quả cũ, kể cả khi lệnh sửa đã tăng phiên bản", async () => {
    const note = await newNote();
    const send = {
      method: "PATCH",
      params: { id: note.id },
      body: { title: "một lần" },
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    };
    const first = await call(updateNote, send);
    const again = await call(updateNote, send);
    expect(first.json.data.version).toBe(2);
    expect(again).toMatchObject({ status: 200, json: { data: first.json.data } });
  });

  it("lệnh không trả dữ liệu cũng phát lại được", async () => {
    let runs = 0;
    const silent = route({ write: true, run: async () => void runs++ });
    const headers = { "idempotency-key": randomUUID() };
    for (let i = 0; i < 2; i++) {
      expect(await call(silent, { headers })).toMatchObject({ status: 200, json: { data: null } });
    }
    expect(runs).toBe(1);
  });

  it("cùng khóa nhưng khác nội dung, đường dẫn, method hoặc If-Match → 409", async () => {
    const note = await newNote();
    const base = {
      method: "PATCH",
      path: `/api/v1/notes/${note.id}`,
      params: { id: note.id },
      body: { title: "gốc" },
      headers: { "if-match": '"1"', "idempotency-key": randomUUID() },
    };
    expect((await call(updateNote, base)).status).toBe(200);
    const changed: CallOptions[] = [
      { body: { title: "khác" } },
      { path: "/api/v1/notes/khac" },
      { method: "PUT" },
      { headers: { ...base.headers, "if-match": '"2"' } },
    ];
    for (const change of changed) {
      expect(await call(updateNote, { ...base, ...change })).toMatchObject({
        status: 409,
        json: errorBody("IDEMPOTENCY_MISMATCH"),
      });
    }
    expect((await call(readNote, { method: "GET", params: { id: note.id } })).json.data).toMatchObject({ title: "gốc", version: 2 });
  });

  it("khóa của A không phát lại kết quả cho B", async () => {
    const send = { body: { title: `note-${randomUUID()}` }, headers: { "idempotency-key": randomUUID() } };
    const mine = await call(createNote, send);
    const theirs = await call(createNote, { ...send, user: b });
    expect(theirs.status).toBe(200);
    expect(theirs.json.data.id).not.toBe(mine.json.data.id);
    expect((await notesOf(b)).map((n) => n.id)).toContain(theirs.json.data.id);
  });

  it("lệnh thất bại không giữ khóa: gửi lại cùng khóa thì chạy được", async () => {
    let fail = true;
    const title = `note-${randomUUID()}`;
    const flaky = route({
      write: true,
      run: async ({ userId, tx }) => {
        await tx`insert into http_test.notes (user_id, title) values (${userId}, ${title})`;
        if (fail) throw new ApiError("INVALID_TRANSITION", 409, { from: "done" });
        return "xong";
      },
    });
    const key = randomUUID();
    const headers = { "idempotency-key": key };
    expect(await call(flaky, { headers })).toMatchObject({
      status: 409,
      json: errorBody("INVALID_TRANSITION", { from: "done" }),
    });
    expect([await titled(title), await keyRows(key)]).toEqual([0, 0]);
    fail = false;
    expect(await call(flaky, { headers })).toMatchObject({ status: 200, json: { data: "xong" } });
    expect([await titled(title), await keyRows(key)]).toEqual([1, 1]);
  });
});

describe("finish: việc làm sau khi đã lưu", () => {
  const noteWith = (finish: (note: { id: string }) => Promise<unknown>) => {
    const runs = { count: 0 };
    const handler = route({
      write: true,
      input: titleInput,
      run: async ({ userId, tx, input }) => {
        runs.count++;
        const [note] = await tx`
          insert into http_test.notes (user_id, title) values (${userId}, ${input.title}) returning id`;
        return { id: note.id as string };
      },
      finish,
    });
    return { handler, runs };
  };

  it("nhận dữ liệu của run và ngữ cảnh; thân trả về là kết quả của finish", async () => {
    const id = randomUUID();
    const finish = vi.fn(async (data: { total: number }) => ({ doubled: data.total * 2 }));
    const handler = route({ versioned: true, input: titleInput, run: async ({ version }) => ({ total: version! + 3 }), finish });
    const { json } = await call(handler, { params: { id }, body: { title: "x" }, headers: { "if-match": '"1"' } });
    expect(json).toEqual({ data: { doubled: 8 }, request_id: REQUEST_ID });
    expect(finish.mock.calls).toEqual([[{ total: 4 }, { userId: a.id, input: { title: "x" }, params: { id } }]]);
  });

  it("GET cũng dùng được, không cần khóa", async () => {
    const handler = route({ run: async () => 3, finish: async (n) => n * 10 });
    expect((await call(handler, { method: "GET" })).json.data).toBe(30);
  });

  // Pool có 5 kết nối. Nếu mỗi yêu cầu giữ một kết nối trong lúc chờ thì yêu cầu thứ 6 không bao giờ tới được đây.
  it("chạy khi không giữ kết nối nào", async () => {
    let waiting = 0, open = () => {};
    const all = new Promise<void>((resolve) => (open = resolve));
    const { handler } = noteWith(async () => {
      if (++waiting === 6) open();
      await all;
    });
    const answers = await Promise.all(Array.from({ length: 6 }, () => call(handler, { body: { title: "x" } })));
    expect(answers.map(({ status }) => status)).toEqual(Array(6).fill(200));
  });

  it("gửi lại cùng khóa: run chạy một lần, finish chạy lại và kết quả của nó không được lưu", async () => {
    const [title, key] = [`note-${randomUUID()}`, randomUUID()];
    const { handler, runs } = noteWith(async ({ id }) => ({ id, code: `bí-mật-${randomUUID()}` }));
    const send = () => call(handler, { body: { title }, headers: { "idempotency-key": key } });
    const [first, again] = [await send(), await send()];
    expect(again.json.data.id).toBe(first.json.data.id);
    expect(again.json.data.code).not.toBe(first.json.data.code);
    expect([runs.count, await titled(title)]).toEqual([1, 1]);
    const [saved] = await admin`select response_ref from app.idempotency_keys where op_id = ${key}`;
    expect(saved.response_ref).toEqual({ data: { id: first.json.data.id } });
  });

  it("ném lỗi sau khi đã lưu: gửi lại cùng khóa chỉ chạy lại finish", async () => {
    let fail = true;
    const [title, key] = [`note-${randomUUID()}`, randomUUID()];
    const { handler, runs } = noteWith(async (note) => {
      if (fail) throw new ApiError("RATE_LIMITED", 429);
      return note;
    });
    const send = () => call(handler, { body: { title }, headers: { "idempotency-key": key } });
    expect((await send()).status).toBe(429);
    fail = false;
    expect(await send()).toMatchObject({ status: 200, json: { data: { id: expect.any(String) } } });
    expect([runs.count, await titled(title)]).toEqual([1, 1]);
  });
});

describe("Origin", () => {
  it.each(["https://evil.example", "null", "http://studyos.test.evil.example", "http://studyos.test:8080", "rác"])(
    "lệnh ghi từ %s → 403 và không ghi gì",
    async (origin) => {
      const title = `note-${randomUUID()}`;
      const { status, json } = await call(createNote, { body: { title }, headers: { origin } });
      expect(status).toBe(403);
      expect(json).toEqual(errorBody("FORBIDDEN"));
      expect(await titled(title)).toBe(0);
    },
  );

  it("route quên khai báo write vẫn bị kiểm tra Origin và Idempotency-Key", async () => {
    let runs = 0;
    const forgot = route({ run: async () => ++runs });
    expect((await call(forgot, { headers: { origin: "https://evil.example" } })).status).toBe(403);
    expect((await call(forgot, { headers: { "idempotency-key": undefined } })).status).toBe(422);
    const headers = { "idempotency-key": randomUUID() };
    expect((await call(forgot, { headers })).json.data).toBe(1);
    expect((await call(forgot, { headers })).json.data).toBe(1);
  });

  it("không có Origin thì vẫn cần Idempotency-Key", async () => {
    const headers = { origin: undefined };
    expect((await call(createNote, { body: { title: "x" }, headers })).status).toBe(200);
    expect((await call(createNote, { body: { title: "x" }, headers: { ...headers, "idempotency-key": undefined } })).status).toBe(422);
  });

  it("sau proxy, so với X-Forwarded-Host", async () => {
    const headers = { host: "10.0.0.5:3000", "x-forwarded-host": "studyos.test" };
    expect((await call(createNote, { body: { title: "x" }, headers })).status).toBe(200);
  });
});

describe("lỗi ngoài dự kiến", () => {
  it("trả 500 chung; log có request_id, không có nội dung người dùng hay SQL", async () => {
    const secret = "nội dung riêng tư\n    at bí mật";
    const broken = route({
      write: true,
      input: titleInput,
      run: async ({ tx, input }) => tx`select ${input.title}::uuid`,
    });
    const key = randomUUID();
    const { status, json } = await call(broken, {
      path: `/api/v1/notes?q=${encodeURIComponent(secret)}`,
      body: { title: secret },
      headers: { "idempotency-key": key },
    });
    expect(status).toBe(500);
    expect(json).toEqual(errorBody("INTERNAL"));
    expect(await keyRows(key)).toBe(0);

    const logged = errorLog.mock.calls.flat().join(" ");
    errorLog.mockClear();
    expect(logged).toContain(json.request_id);
    expect(logged).toContain("22P02");
    expect(logged).toContain("http.test.ts"); // còn dấu vết để tìm chỗ lỗi
    for (const text of [logged, JSON.stringify(json)]) {
      expect(text).not.toMatch(/riêng tư|bí mật|select|uuid/i);
      expect(text).not.toContain(a.accessToken);
    }
  });

  it("giá trị ném ra không phải Error vẫn thành 500, không lộ giá trị", async () => {
    const odd = route({ run: () => Promise.reject("riêng tư") });
    const { status, json } = await call(odd, { method: "GET" });
    const logged = errorLog.mock.calls.flat().join(" ");
    errorLog.mockClear();
    expect(status).toBe(500);
    expect(logged).toContain(json.request_id);
    expect(logged).not.toContain("riêng tư");
  });
});

describe("api() phía trình duyệt", () => {
  // Trình duyệt tự thêm Origin và cookie; ở đây test làm việc đó rồi đưa thẳng vào route thật.
  const connect = (handler: RouteHandler, params?: Record<string, string>) => {
    const sent: Request[] = [];
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      if (typeof input !== "string" || !input.startsWith("/")) return realFetch(input, init);
      const request = new Request(`${ORIGIN}${input}`, init);
      request.headers.set("host", new URL(ORIGIN).host);
      if (request.method !== "GET") request.headers.set("origin", ORIGIN);
      sent.push(request.clone());
      return requestJar.run({ cookies: a.cookies, written: [] }, () =>
        handler(request, nextContext(params)),
      );
    });
    return sent;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("tạo bản ghi, tự sinh khóa mới cho mỗi lần gọi", async () => {
    const sent = connect(createNote);
    const title = `note-${randomUUID()}`;
    const note = await api<{ title: string; version: number }>("POST", "/notes", { title });
    await api("POST", "/notes", { title });
    expect(note).toMatchObject({ title, version: 1 });
    expect(sent[0].url).toBe(`${ORIGIN}/api/v1/notes`);
    const keys = sent.map((r) => r.headers.get("idempotency-key"));
    expect(new Set(keys).size).toBe(2);
    expect(await titled(title)).toBe(2);
  });

  it("bấm Lưu hai lần với cùng khóa chỉ tạo một bản ghi", async () => {
    connect(createNote);
    const title = `note-${randomUUID()}`;
    const save = () => api("POST", "/notes", { title }, { idempotencyKey: key });
    const key = randomUUID();
    const [first, second] = await Promise.all([save(), save()]);
    expect(second).toEqual(first);
    expect(await titled(title)).toBe(1);
  });

  it("gửi version qua If-Match và ném ApiError khi lỗi", async () => {
    const note = await newNote();
    connect(updateNote, { id: note.id });
    const edit = () => api("PATCH", `/notes/${note.id}`, { title: "mới" }, { version: 1 });
    expect(await edit()).toMatchObject({ version: 2 });
    const error = await edit().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "VERSION_CONFLICT", status: 409, message: expect.stringMatching(/\S/) });
  });

  it("GET không gửi Idempotency-Key", async () => {
    const note = await newNote();
    const sent = connect(readNote, { id: note.id });
    expect(await api("GET", `/notes/${note.id}`)).toEqual(note);
    expect(sent[0].headers.has("idempotency-key")).toBe(false);
  });

  it("phản hồi không phải JSON của hợp đồng (proxy lỗi) thành ApiError", async () => {
    vi.stubGlobal("fetch", async () => new Response("<h1>Bad gateway</h1>", { status: 502 }));
    await expect(api("GET", "/notes")).rejects.toMatchObject({ code: "INTERNAL", status: 502 });
  });
});
