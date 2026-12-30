import { randomUUID } from "node:crypto";
import { unstable_doesMiddlewareMatch as proxyMatches } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as changePassword } from "@/app/api/v1/auth/change-password/route";
import { POST as recover } from "@/app/api/v1/auth/recover/route";
import { POST as reset } from "@/app/api/v1/auth/reset/route";
import { POST as signIn } from "@/app/api/v1/auth/sign-in/route";
import { POST as signOut } from "@/app/api/v1/auth/sign-out/route";
import { GET as callback } from "@/app/auth/callback/route";
import { config as proxyConfig, proxy } from "@/proxy";
import { getUserId, requireUser } from "@/shared/auth/session";
import { closeDb } from "@/shared/db/client";
import { addressOf } from "@/shared/auth/account";
import { passwordForAuth } from "@/shared/auth/password";
import { admin, cleanup, createUser, recoveryLinks } from "./helpers";

type Options = { httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number };
type Written = { name: string; value: string; options: Options };

/** Trình duyệt giả: giữ cookie giữa các yêu cầu, và ghi lại mọi lần server đặt cookie. */
class Browser {
  written: Written[] = [];
  /** Như server component: Next cấm ghi cookie. */
  readOnly = false;
  constructor(public cookies = new Map<string, string>()) {}
  set(name: string, value: string, options: Options = {}) {
    if (this.readOnly) throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
    this.written.push({ name, value, options });
    if (options.maxAge === 0) this.cookies.delete(name);
    else this.cookies.set(name, value);
  }
  copy() {
    return new Browser(new Map(this.cookies));
  }
}

const current = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  Object.assign(globalThis, { AsyncLocalStorage }); // như Next làm khi khởi động; next/server cần nó
  return new AsyncLocalStorage<{ browser: Browser; headers: Headers }>();
});
vi.mock("next/headers", () => ({
  cookies: async () => {
    const { browser } = current.getStore()!;
    return {
      getAll: () => [...browser.cookies].map(([name, value]) => ({ name, value })),
      set: (name: string, value: string, options: Options) => browser.set(name, value, options),
    };
  },
  headers: async () => current.getStore()!.headers,
}));

// after() chỉ chạy bên trong Next. Bản thay này chạy ngay và giữ lại lời hứa để test chờ được.
const background = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => void background.push(task()),
}));

// Phải nằm trong danh sách địa chỉ được phép của Auth (supabase/config.toml).
const ORIGIN = "http://127.0.0.1:3000";
const AUTH = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
const PASSWORD = "mat-khau-dung-1";
type Handler = (request: Request) => Promise<Response>;
type PostOptions = { browser?: Browser; headers?: Record<string, string | undefined>; rawBody?: string };

async function post(handler: Handler, body?: unknown, { browser = new Browser(), headers, rawBody }: PostOptions = {}) {
  const sent = new Headers();
  for (const [name, value] of Object.entries({ host: new URL(ORIGIN).host, origin: ORIGIN, ...headers })) {
    if (value !== undefined) sent.set(name, value);
  }
  const request = new Request(`${ORIGIN}/api/v1/auth/x`, {
    method: "POST",
    headers: sent,
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const response = await current.run({ browser, headers: sent }, () => handler(request));
  const text = await response.text();
  // Không câu trả lời nào được mang token, dù thành công hay thất bại.
  expect(text).not.toMatch(/eyJ|access_token|refresh_token/);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return { status: response.status, json: JSON.parse(text), browser };
}

const inBrowser = <T>(browser: Browser, run: () => Promise<T>) =>
  current.run({ browser, headers: new Headers() }, run);
const whoAmI = (browser: Browser) => inBrowser(browser, getUserId);

/** Tài khoản do chủ app cấp, đã đăng nhập trong một trình duyệt mới. */
async function register() {
  const email = `auth-${randomUUID()}@example.test`;
  const { id } = await createUser({ email, password: PASSWORD, metadata: { display_name: "Nguyễn An" } });
  const { browser, status } = await post(signIn, { email, password: PASSWORD });
  expect(status).toBe(200);
  return { email, browser, id };
}

const failure = (code: string, message: unknown = expect.any(String)) => ({
  error: { code, message },
  request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
});

/** Đặt phản hồi của Auth cho mọi lần gọi trong test này, và ghi lại các yêu cầu đã gửi đi. */
function stubAuth(status: number, body: unknown) {
  const sent: { url: string; headers: Headers }[] = [];
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers) });
    return Response.json(body, { status });
  });
  return sent;
}
/** Auth thật, nhưng mỗi câu trả lời đến chậm `ms`. Trả về danh sách địa chỉ đã gọi. */
function slowAuth(ms: number) {
  const real = fetch;
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
    urls.push(String(url));
    const response = await real(url, init);
    await new Promise((done) => setTimeout(done, ms));
    return response;
  });
  return urls;
}
const authDown = () => vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");

/** Bấm liên kết trong thư: Auth kiểm tra rồi chuyển về địa chỉ callback của app. */
const openMail = async (link: string) => (await fetch(link, { redirect: "manual" })).headers.get("location")!;

async function openCallback(url: string, browser: Browser) {
  const request = new Request(url);
  const response = await current.run({ browser, headers: new Headers() }, () => callback(request));
  expect(response.headers.get("cache-control")).toBe("no-store");
  return { status: response.status, location: response.headers.get("location") };
}

function readSession(browser: Browser) {
  const parts = [...browser.cookies].filter(([name]) => /auth-token(\.\d+)?$/.test(name)).sort();
  const text = Buffer.from(parts.map(([, v]) => v).join("").replace(/^base64-/, ""), "base64url").toString();
  return { parts, session: JSON.parse(text) };
}

/** Kẻ lấy được token gọi thẳng Auth bằng khóa công khai, không qua app. */
async function directUpdate(browser: Browser, body: object) {
  const response = await fetch(`${AUTH}/user`, {
    method: "PUT",
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      Authorization: `Bearer ${readSession(browser).session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, code: (await response.json()).error_code };
}

/** Đánh dấu token trong cookie là đã hết hạn, nên lần đọc tới phải làm mới. */
function expireToken(browser: Browser) {
  const { parts, session } = readSession(browser);
  for (const [name] of parts) browser.cookies.delete(name);
  const value = Buffer.from(JSON.stringify({ ...session, expires_at: 1, expires_in: -1 })).toString("base64url");
  browser.cookies.set(parts[0][0].replace(/\.\d+$/, ""), `base64-${value}`);
}

async function openRecovery(email: string) {
  const { browser, status } = await post(recover, { email });
  expect(status).toBe(200);
  const [link] = await recoveryLinks(email);
  expect(await openCallback(await openMail(link), browser)).toEqual({ status: 303, location: "/reset" });
  return browser;
}

let errorLog: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  const calls = errorLog.mock.calls.slice();
  errorLog.mockRestore();
  expect(calls).toEqual([]);
});
afterAll(async () => {
  await cleanup();
});
const takeLog = () => {
  const text = JSON.stringify(errorLog.mock.calls);
  errorLog.mockClear();
  return text;
};

describe("không có tự đăng ký", () => {
  it("gọi thẳng Auth bằng khóa công khai cũng bị từ chối, bằng mật khẩu lẫn bằng thư", async () => {
    const email = `la-${randomUUID()}@example.test`;
    const direct = (path: string, body: object) =>
      fetch(`${AUTH}${path}`, {
        method: "POST",
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const signUp = await direct("/signup", { email, password: PASSWORD });
    expect({ status: signUp.status, code: (await signUp.json()).error_code }).toEqual({
      status: 422,
      code: "signup_disabled",
    });
    expect((await direct("/otp", { email, create_user: true })).status).toBe(422);
    expect(await admin`select 1 from auth.users where email = ${email}`).toHaveLength(0);
  });
});

describe("đăng nhập", () => {
  it("cookie phiên HttpOnly, SameSite=Lax; email không phân biệt hoa thường và khoảng trắng", async () => {
    const { email } = await register();
    const { status, browser } = await post(signIn, { email: `  ${email.toUpperCase()} `, password: PASSWORD });
    expect(status).toBe(200);
    expect(browser.written.length).toBeGreaterThan(0);
    for (const { options } of browser.written) {
      expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", secure: false });
    }
  });

  it("cookie có Secure ở production", async () => {
    const { email } = await register();
    vi.stubEnv("NODE_ENV", "production");
    const { browser } = await post(signIn, { email, password: PASSWORD });
    expect(browser.written.length).toBeGreaterThan(0);
    expect(browser.written.every(({ options }) => options.secure && options.httpOnly)).toBe(true);
  });

  it("đúng mật khẩu → tên thật, trang quay lại; next lạ bị bỏ qua", async () => {
    const { email, id } = await register();
    const good = await post(signIn, { email, password: PASSWORD, next: "/tasks?view=week" });
    expect({ status: good.status, data: good.json.data }).toEqual({
      status: 200,
      data: { name: "Nguyễn An", next: "/tasks?view=week" },
    });
    expect(await whoAmI(good.browser)).toBe(id);
    const evil = await post(signIn, { email, password: PASSWORD, next: "https://evil.example" });
    expect(evil.json.data.next).toBe("/today");
  });

  it("sai mật khẩu, email lạ và tài khoản bị khóa: cùng mã, cùng nội dung, thời gian gần nhau", async () => {
    const { email } = await register();
    const banned = await register();
    await admin`update auth.users set banned_until = now() + interval '1 day' where id = ${banned.id}`;
    const attempts = [
      { email, password: "sai-mat-khau" },
      { email: `la-${randomUUID()}@example.test`, password: "sai-mat-khau" },
      { email: banned.email, password: PASSWORD },
    ];
    for (const body of attempts) {
      const started = performance.now();
      const { status, json, browser } = await post(signIn, body);
      expect(status).toBe(401);
      expect(json).toEqual(failure("INVALID_CREDENTIALS", "Tên tài khoản hoặc mật khẩu không đúng"));
      expect(browser.written).toEqual([]);
      // Không có mức sàn, email lạ mất khoảng 3 ms còn sai mật khẩu khoảng 55 ms.
      expect(performance.now() - started).toBeGreaterThanOrEqual(490);
    }
  });

  it("không đọc được hồ sơ sau khi đã đăng nhập → vẫn thành công, tên lấy từ Auth, có log", async () => {
    const { email } = await register();
    await closeDb();
    vi.stubEnv("DATABASE_URL", "postgres://app_runtime:x@127.0.0.1:1/postgres");
    const { status, json, browser } = await post(signIn, { email, password: PASSWORD });
    await closeDb();
    expect({ status, name: json.data?.name }).toEqual({ status: 200, name: "Nguyễn An" });
    expect(await whoAmI(browser)).toBeTruthy();
    const log = takeLog();
    expect(log).toContain("[auth]");
    expect(log).not.toContain(email);
  });

  it("tài khoản tạo ở nơi khác mà chưa xác nhận email → EMAIL_NOT_CONFIRMED, chỉ khi mật khẩu đúng", async () => {
    const { email, id } = await register();
    await admin`update auth.users set email_confirmed_at = null where id = ${id}`;
    const { status, json } = await post(signIn, { email, password: PASSWORD });
    expect({ status, json }).toEqual({ status: 403, json: failure("EMAIL_NOT_CONFIRMED") });
    expect((await post(signIn, { email, password: "sai-mat-khau" })).json.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("tài khoản chỉ có tên", () => {
  const named = async (password: string) => {
    const name = `t${randomUUID().slice(0, 12)}`, email = addressOf(name);
    await createUser({ email, password: passwordForAuth(password, null), metadata: { display_name: "Nguyễn An" } });
    return { name, email };
  };

  it("đăng nhập bằng tên và mật khẩu ngắn, tự đổi sang mật khẩu ngắn khác; câu trả lời không lộ địa chỉ nội bộ", async () => {
    const { name } = await named("1234");
    const first = await post(signIn, { email: ` ${name.toUpperCase()} `, password: "1234" });
    expect({ status: first.status, data: first.json.data }).toEqual({ status: 200, data: { name: "Nguyễn An", next: "/today" } });
    expect((await post(signIn, { email: name, password: "1235" })).status).toBe(401);
    const changed = await post(changePassword, { currentPassword: "1234", newPassword: "ab" }, { browser: first.browser });
    expect(changed.status, JSON.stringify(changed.json)).toBe(200);
    expect((await post(signIn, { email: name, password: "1234" })).status).toBe(401);
    expect((await post(signIn, { email: name, password: "ab" })).status).toBe(200);
  });

  it("quên mật khẩu: trả lời như mọi email, nhưng không gọi Auth", async () => {
    const { name } = await named("1234");
    const sent = stubAuth(200, {});
    const started = performance.now();
    expect((await post(recover, { email: name })).status).toBe(200);
    expect(performance.now() - started).toBeGreaterThanOrEqual(1400);
    expect(sent).toEqual([]);
  });
});

describe("đăng nhập khi trình duyệt còn phiên khôi phục", () => {
  it("phiên khôi phục bị kết thúc, còn trong giờ hay đã quá giờ; phiên mới và máy khác không sao", async () => {
    for (const late of [false, true]) {
      const { email, id, browser: other } = await register();
      const browser = await openRecovery(email);
      if (late) {
        await admin`
          update auth.mfa_amr_claims set created_at = now() - interval '61 minutes', updated_at = now() - interval '61 minutes'
          where session_id in (select id from auth.sessions where user_id = ${id}) and authentication_method = 'recovery'`;
        expireToken(browser);
      }
      const recovery = browser.copy();
      expect((await post(signIn, { email, password: PASSWORD }, { browser })).status).toBe(200);
      expect(await whoAmI(browser)).toBe(id);
      expect(await whoAmI(other)).toBe(id);
      expect(await whoAmI(recovery)).toBeNull();
    }
  }, 20_000);

  it("người khác đăng nhập trên cùng trình duyệt cũng kết thúc phiên đó", async () => {
    const browser = await openRecovery((await register()).email);
    const recovery = browser.copy();
    const second = await register();
    expect((await post(signIn, { email: second.email, password: PASSWORD }, { browser })).status).toBe(200);
    expect(await whoAmI(browser)).toBe(second.id);
    expect(await whoAmI(recovery)).toBeNull();
  }, 15_000);

  it("sai mật khẩu thì phiên khôi phục còn nguyên", async () => {
    const { email } = await register();
    const browser = await openRecovery(email);
    expect((await post(signIn, { email, password: "sai-mat-khau" }, { browser })).status).toBe(401);
    expect((await post(reset, { password: "mat-khau-moi-9" }, { browser })).status).toBe(200);
  }, 15_000);

  it("phiên thường trước đó không bị đụng tới", async () => {
    const { email, id, browser } = await register();
    const before = browser.copy();
    expect((await post(signIn, { email, password: PASSWORD }, { browser })).status).toBe(200);
    expect(await whoAmI(before)).toBe(id);
  });

  it.each(["lỗi", "treo"])("Auth %s khi kết thúc phiên đó: đăng nhập vẫn thành công, có log, không có email", async (how) => {
    const { email, id } = await register();
    const browser = await openRecovery(email);
    const real = fetch;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).includes("/logout")) return real(url, init);
      if (how === "lỗi") return Response.json({ code: 500, error_code: "unexpected_failure", msg: "x" }, { status: 500 });
      return new Promise<Response>((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)));
    });
    const started = performance.now();
    const { status } = await post(signIn, { email, password: PASSWORD }, { browser });
    expect(performance.now() - started).toBeLessThan(4000);
    vi.unstubAllGlobals();
    expect(status).toBe(200);
    expect(await whoAmI(browser)).toBe(id);
    const log = takeLog();
    expect(log).toContain("không hủy được phiên khôi phục");
    expect(log).not.toContain(email);
  }, 15_000);

  it("token cũ hết hạn mà Auth không cho làm mới: chưa biết là phiên gì thì phải có log", async () => {
    const { email, id } = await register();
    const browser = await openRecovery(email);
    expireToken(browser);
    const real = fetch;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) =>
      String(url).includes("grant_type=refresh_token")
        ? Response.json({ code: 429, error_code: "over_request_rate_limit", msg: "x" }, { status: 429 })
        : real(url, init));
    const { status } = await post(signIn, { email, password: PASSWORD }, { browser });
    vi.unstubAllGlobals();
    expect(status).toBe(200);
    expect(await whoAmI(browser)).toBe(id);
    expect(takeLog()).toContain("[auth] không hủy được phiên khôi phục");
  }, 15_000);
});

describe("mọi route đăng nhập", () => {
  const body = { email: "a@example.test", password: PASSWORD };
  const all: [string, Handler][] = [
    ["sign-in", signIn],
    ["recover", recover],
    ["reset", reset],
    ["change-password", changePassword],
    ["sign-out", signOut],
  ];

  it.each(all)("%s: thiếu Origin hoặc Origin lạ → 403, không gọi Auth", async (_name, handler) => {
    const sent = stubAuth(500, {});
    for (const origin of [undefined, "https://evil.example", "null"]) {
      const { status, json } = await post(handler, body, { headers: { origin } });
      expect({ status, json }).toEqual({ status: 403, json: failure("FORBIDDEN") });
    }
    expect(sent).toEqual([]);
  });

  it.each(all.slice(0, 2))("%s: bị giới hạn → 429 Thử lại sau ít phút", async (_name, handler) => {
    stubAuth(429, { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" });
    const { status, json } = await post(handler, body);
    expect({ status, json }).toEqual({
      status: 429,
      json: failure("RATE_LIMITED", expect.stringContaining("Thử lại sau ít phút")),
    });
  });

  it.each(all.slice(0, 2))("%s: Auth không trả lời → 500, log không có email hay mật khẩu", async (_name, handler) => {
    authDown();
    const { status, json } = await post(handler, body);
    expect({ status, json }).toEqual({ status: 500, json: failure("INTERNAL") });
    const log = takeLog();
    expect(log).toContain("[api]");
    expect(log).not.toMatch(/a@example\.test|mat-khau/);
  });

  it("thân không phải JSON → 422", async () => {
    expect((await post(signIn, undefined, { rawBody: "{" })).status).toBe(422);
  });
});

describe("Auth không trả lời kịp trong API", () => {
  it("đăng nhập: 500 sau khoảng 8 giây, không đặt cookie, kể cả khi Auth trả lời sau đó", async () => {
    const { email } = await register();
    slowAuth(9000);
    const started = performance.now();
    const { status, browser } = await post(signIn, { email, password: PASSWORD });
    expect(status).toBe(500);
    expect(performance.now() - started).toBeLessThan(8800);
    await new Promise((done) => setTimeout(done, 1500));
    expect(browser.written).toEqual([]);
    takeLog();
  }, 20_000);

  it("đọc phiên khi token hết hạn và Auth tắt: lỗi sau khoảng 8 giây, không đụng cookie", async () => {
    const { browser } = await register();
    expireToken(browser);
    const before = new Map(browser.cookies);
    authDown();
    const started = performance.now();
    await expect(whoAmI(browser)).rejects.toMatchObject({ name: "AuthRetryableFetchError" });
    expect(performance.now() - started).toBeLessThan(8800);
    expect(browser.cookies).toEqual(before);
    takeLog();
  }, 40_000);

  it("database treo khi đọc tên: đăng nhập vẫn thành công", async () => {
    const { email } = await register();
    const { createServer } = await import("node:net");
    const silent = createServer(() => {});
    await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
    await closeDb();
    vi.stubEnv("DATABASE_URL", `postgres://x:x@127.0.0.1:${(silent.address() as { port: number }).port}/postgres`);
    const { status, json } = await post(signIn, { email, password: PASSWORD });
    expect({ status, name: json.data?.name }).toEqual({ status: 200, name: "Nguyễn An" });
    expect(takeLog()).toContain("[auth]");
    vi.unstubAllEnvs();
    await closeDb();
    silent.close();
  }, 20_000);
});

describe("địa chỉ người dùng gửi cho Auth", () => {
  const send = async (headers: Record<string, string>) => {
    const sent = stubAuth(400, { code: 400, error_code: "invalid_credentials", msg: "x" });
    await post(signIn, { email: `ip-${randomUUID()}@example.test`, password: PASSWORD }, { headers });
    return { ip: sent[0].headers.get("sb-forwarded-for"), key: sent[0].headers.get("apikey") };
  };
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  it("chưa cấu hình CLIENT_IP_HEADER thì không tin header nào của client", async () => {
    vi.stubEnv("CLIENT_IP_HEADER", "");
    const forged = { "x-forwarded-for": "203.0.113.9", "sb-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" };
    expect(await send(forged)).toEqual({ ip: null, key: publishable });
  });

  it("đã cấu hình: lấy địa chỉ cuối, do proxy của mình thêm vào; giá trị không phải IP thì bỏ", async () => {
    vi.stubEnv("CLIENT_IP_HEADER", "x-forwarded-for");
    expect(await send({ "x-forwarded-for": "203.0.113.9, 198.51.100.7" })).toEqual({
      ip: "198.51.100.7",
      key: process.env.SUPABASE_SECRET_KEY,
    });
    expect(await send({ "x-forwarded-for": "198.51.100.7, evil" })).toEqual({ ip: null, key: publishable });
    expect(await send({})).toEqual({ ip: null, key: publishable });
  });

  it("đăng nhập và đọc phiên vẫn chạy với Auth thật khi gửi kèm địa chỉ", async () => {
    const { email, id } = await register();
    vi.stubEnv("CLIENT_IP_HEADER", "x-real-ip");
    const headers = { "x-real-ip": "198.51.100.7" };
    const { status, browser } = await post(signIn, { email, password: PASSWORD }, { headers });
    expect(status).toBe(200);
    expect(await current.run({ browser, headers: new Headers(headers) }, getUserId)).toBe(id);
  });
});

describe("đăng xuất", () => {
  it("xóa cookie và kết thúc phiên ở server: cookie đã sao chép không dùng được; máy khác vẫn đăng nhập", async () => {
    const { email, browser, id } = await register();
    const other = (await post(signIn, { email, password: PASSWORD })).browser;
    const stolen = browser.copy();
    const { status, json } = await post(signOut, undefined, { browser });
    expect({ status, data: json.data }).toEqual({ status: 200, data: null });
    expect([...browser.cookies.keys()].filter((name) => /auth-token(\.\d+)?$/.test(name))).toEqual([]);
    expect(await whoAmI(stolen)).toBeNull();
    expect(await whoAmI(other)).toBe(id);
  });

  it("chưa đăng nhập vẫn thành công", async () => {
    expect((await post(signOut)).status).toBe(200);
  });

  it("Auth hỏng → 500 và giữ cookie, để bấm lại được chứ không báo đã đăng xuất", async () => {
    const { browser, id } = await register();
    authDown();
    expect((await post(signOut, undefined, { browser })).status).toBe(500);
    takeLog();
    vi.unstubAllEnvs();
    expect(await whoAmI(browser)).toBe(id);
  });
});

describe("đăng xuất với token đã hết hạn", () => {
  const sessionNames = (browser: Browser) =>
    [...browser.cookies.keys()].filter((name) => /auth-token(\.\d+)?$/.test(name));

  it("làm mới đúng một lần rồi kết thúc phiên", async () => {
    const { browser } = await register();
    expireToken(browser);
    const copy = browser.copy();
    const urls = slowAuth(0);
    expect((await post(signOut, undefined, { browser })).status).toBe(200);
    expect(urls.filter((url) => url.includes("grant_type=refresh_token"))).toHaveLength(1);
    vi.unstubAllGlobals();
    expect(sessionNames(browser)).toEqual([]);
    expect(await whoAmI(copy)).toBeNull();
  });

  it.each(["refresh_token_not_found", "session_expired", "refresh_token_already_used"])(
    "phiên đã kết thúc từ trước (%s) → 200 và xóa cookie",
    async (error_code) => {
      const { browser } = await register();
      expireToken(browser);
      stubAuth(400, { code: 400, error_code, msg: "x" });
      expect((await post(signOut, undefined, { browser })).status).toBe(200);
      expect(sessionNames(browser)).toEqual([]);
    },
  );
});

describe("khôi phục mật khẩu", () => {
  it("email có thật và email lạ: cùng câu trả lời, cùng loại cookie, thời gian có mức sàn", async () => {
    const { email } = await register();
    const shape = async (address: string) => {
      const started = performance.now();
      const { status, json, browser } = await post(recover, { email: address });
      const took = performance.now() - started;
      expect(took).toBeGreaterThanOrEqual(1490);
      expect(took).toBeLessThan(1900);
      const cookies = browser.written.map(({ name, value, options }) => [
        name.replace(/flow-[0-9a-f-]+-code/, "flow-ID-code"),
        value.length,
        options,
      ]);
      return { status, data: json.data, cookies };
    };
    const known = await shape(email);
    expect(known).toMatchObject({ status: 200, data: null });
    expect(await shape(`la-${randomUUID()}@example.test`)).toEqual(known);
    // Gửi quá dày chỉ xảy ra với email có thật, nên cũng không được lộ ra.
    stubAuth(429, { code: 429, error_code: "over_email_send_rate_limit", msg: "x" });
    expect(await shape(email)).toEqual(known);
    // Máy chủ thư hỏng cũng vậy; để lại log cho người vận hành.
    stubAuth(500, { code: 500, error_code: "unexpected_failure", msg: "Error sending recovery email" });
    expect(await shape(email)).toEqual(known);
    // Auth hết giờ khi đang gửi thư.
    stubAuth(504, { code: 504, error_code: "request_timeout", msg: "Processing this request timed out" });
    expect(await shape(email)).toEqual(known);
    const log = takeLog();
    for (const reason of ["over_email_send_rate_limit", "500", "504"]) expect(log).toContain(reason);
    expect(log).not.toContain(email);
  }, 15_000);

  it("máy chủ thư chậm: vẫn trả lời đúng hạn, liên kết đến sau vẫn mở được", async () => {
    const { email } = await register();
    slowAuth(3000);
    const started = performance.now();
    const { status, browser } = await post(recover, { email });
    expect(status).toBe(200);
    expect(performance.now() - started).toBeLessThan(1900);
    const sent = browser.written.length;
    expect(sent).toBeGreaterThan(0);
    await Promise.all(background.splice(0));
    expect(browser.written.length).toBe(sent);
    vi.unstubAllGlobals();
    const [link] = await recoveryLinks(email);
    expect(await openCallback(await openMail(link), browser)).toEqual({ status: 303, location: "/reset" });
  }, 15_000);

  it("Auth báo lỗi sau khi đã trả lời: ghi log theo mã, không có email, không đổi cookie", async () => {
    vi.stubGlobal("fetch", async () => {
      await new Promise((done) => setTimeout(done, 2000));
      return Response.json({ code: 500, error_code: "unexpected_failure", msg: "a@example.test" }, { status: 500 });
    });
    const { status, browser } = await post(recover, { email: "a@example.test" });
    const sent = browser.written.length;
    expect(status).toBe(200);
    await Promise.all(background.splice(0));
    expect(browser.written.length).toBe(sent);
    const log = takeLog();
    expect(log).toContain("[auth]");
    expect(log).not.toContain("a@example.test");
  }, 15_000);

  it("liên kết trong thư → đặt mật khẩu mới, đăng xuất máy khác, mật khẩu cũ hết dùng", async () => {
    const { email, id, browser: other } = await register();
    const browser = await openRecovery(email);
    const { status, json } = await post(reset, { password: "mat-khau-moi-3" }, { browser });
    expect({ status, data: json.data }).toEqual({ status: 200, data: { next: "/today" } });
    expect(await whoAmI(browser)).toBe(id);
    expect(await whoAmI(other)).toBeNull();
    expect((await post(signIn, { email, password: PASSWORD })).status).toBe(401);
    expect((await post(signIn, { email, password: "mat-khau-moi-3" })).status).toBe(200);
  }, 15_000);

  it("sau khi đặt lại, phiên thành phiên thường: token bị lấy cắp không đổi được mật khẩu nữa", async () => {
    for (const password of ["mat-khau-moi-6", PASSWORD]) {
      const { email, id } = await register();
      const browser = await openRecovery(email);
      const recovery = browser.copy();
      expect((await post(reset, { password }, { browser })).status).toBe(200);
      expect(await whoAmI(browser)).toBe(id);
      expect(await directUpdate(browser, { password: "ke-trom-dat-1" })).toEqual({
        status: 400,
        code: "current_password_required",
      });
      expect(await whoAmI(recovery)).toBeNull();
      expect((await post(reset, { password: "mat-khau-moi-7" }, { browser })).status).toBe(403);
    }
  }, 20_000);

  it("đặt lại đúng mật khẩu cũ vẫn đăng xuất máy khác", async () => {
    const { email, browser: other } = await register();
    const browser = await openRecovery(email);
    expect((await post(reset, { password: PASSWORD }, { browser })).status).toBe(200);
    expect(await whoAmI(other)).toBeNull();
  }, 15_000);

  it("bấm gửi lại quá sớm, Auth từ chối: liên kết đã gửi vẫn mở được", async () => {
    const { email } = await register();
    const { browser } = await post(recover, { email });
    stubAuth(429, { code: 429, error_code: "over_email_send_rate_limit", msg: "x" });
    expect((await post(recover, { email }, { browser })).status).toBe(200);
    expect(takeLog()).toContain("over_email_send_rate_limit");
    vi.unstubAllGlobals();
    const [link] = await recoveryLinks(email);
    expect(await openCallback(await openMail(link), browser)).toEqual({ status: 303, location: "/reset" });
  }, 15_000);

  it("liên kết mở ở trình duyệt khác, dùng lại, hoặc đã hết hạn → về trang khôi phục", async () => {
    const { email } = await register();
    const { browser } = await post(recover, { email });
    const [link] = await recoveryLinks(email);
    const url = await openMail(link);
    const stranger = new Browser();
    const rejected = { status: 303, location: "/recover?error=link" };
    expect(await openCallback(url, stranger)).toEqual(rejected);
    expect(await whoAmI(stranger)).toBeNull();
    expect((await openCallback(url, browser)).location).toBe("/reset");
    expect(await openCallback(url, browser.copy())).toEqual(rejected);
    const expired = await openMail(link);
    expect(await openCallback(expired, new Browser())).toEqual(rejected);
  }, 15_000);

  it("Origin và Host bị giả cùng nhau: thư không dẫn về trang của kẻ gửi", async () => {
    const { email } = await register();
    await post(recover, { email }, { headers: { host: "evil.example", origin: "https://evil.example" } });
    const [link] = await recoveryLinks(email);
    expect(new URL(await openMail(link)).origin).toBe(ORIGIN);
  }, 15_000);

  it("phiên thường, phiên khôi phục quá một giờ, hoặc không có phiên → 403 RECOVERY_REQUIRED", async () => {
    const { email, id, browser: ordinary } = await register();
    const old = await openRecovery(email);
    await admin`
      update auth.mfa_amr_claims set created_at = now() - interval '61 minutes', updated_at = now() - interval '61 minutes'
      where session_id in (select id from auth.sessions where user_id = ${id}) and authentication_method = 'recovery'`;
    expireToken(old); // token mới, vẫn thuộc phiên khôi phục đó, mang thời điểm vừa sửa
    const late = await post(reset, { password: "mat-khau-moi-4" }, { browser: old });
    expect(await whoAmI(old)).toBe(id);
    for (const result of [
      late,
      await post(reset, { password: "mat-khau-moi-4" }, { browser: ordinary }),
      await post(reset, { password: "mat-khau-moi-4" }),
    ]) {
      expect({ status: result.status, json: result.json }).toEqual({ status: 403, json: failure("RECOVERY_REQUIRED") });
    }
    expect((await post(signIn, { email, password: PASSWORD })).status).toBe(200);
  }, 15_000);
});

describe("đổi mật khẩu khi Auth chậm", () => {
  const NEW = "mat-khau-moi-8";
  const works = async (email: string, password: string) => (await post(signIn, { email, password })).status === 200;
  const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
  const oneSession = async (id: string) =>
    expect(await admin`select 1 from auth.sessions where user_id = ${id}`).toHaveLength(1);

  it("đặt lại, mỗi lời gọi 1,5 giây: thành công, trình duyệt giữ phiên còn sống và phiên khôi phục đã hủy", async () => {
    const { email, id } = await register();
    const browser = await openRecovery(email);
    const recovery = browser.copy();
    slowAuth(1500);
    const { status } = await post(reset, { password: NEW }, { browser });
    vi.unstubAllGlobals();
    expect(status).toBe(200);
    expect(await whoAmI(browser)).toBe(id);
    expect(await whoAmI(recovery)).toBeNull();
    expect(await works(email, NEW)).toBe(true);
  }, 30_000);

  it("đặt lại, mỗi lời gọi 3 giây: thành công, chưa đổi được phiên thì giữ phiên khôi phục", async () => {
    const { email, id } = await register();
    const browser = await openRecovery(email);
    slowAuth(3000);
    const { status } = await post(reset, { password: NEW }, { browser });
    expect(status).toBe(200);
    expect(takeLog()).toContain("không thay được phiên khôi phục");
    await pause(4000);
    vi.unstubAllGlobals();
    expect(await whoAmI(browser)).toBe(id);
    expect(await works(email, NEW)).toBe(true);
  }, 30_000);

  it("đặt lại, chưa kiểm tra xong phiên khi hết giờ: 500 và mật khẩu không đổi sau đó", async () => {
    const { email } = await register();
    const browser = await openRecovery(email);
    slowAuth(9000);
    expect((await post(reset, { password: NEW }, { browser })).status).toBe(500);
    await pause(4000);
    takeLog();
    vi.unstubAllGlobals();
    expect(await works(email, PASSWORD)).toBe(true);
  }, 30_000);

  it.each([1500, 3000])("tự đổi, mỗi lời gọi %i ms: thành công, chỉ còn phiên này", async (ms) => {
    const { email, id, browser } = await register();
    slowAuth(ms);
    const { status } = await post(changePassword, { currentPassword: PASSWORD, newPassword: NEW }, { browser });
    vi.unstubAllGlobals();
    errorLog.mockClear(); // bước dọn dẹp có thể bị bỏ vì chậm
    expect(status).toBe(200);
    expect(await whoAmI(browser)).toBe(id);
    await oneSession(id);
    expect(await works(email, NEW)).toBe(true);
  }, 30_000);

  it("tự đổi, chưa kiểm tra xong mật khẩu cũ khi hết giờ: 500 và mật khẩu không đổi sau đó", async () => {
    const { email, browser } = await register();
    slowAuth(4500);
    const { status } = await post(changePassword, { currentPassword: PASSWORD, newPassword: NEW }, { browser });
    expect(status).toBe(500);
    await pause(7000);
    takeLog();
    vi.unstubAllGlobals();
    expect(await works(email, PASSWORD)).toBe(true);
    expect(await works(email, NEW)).toBe(false);
  }, 30_000);
});

describe("callback", () => {
  it("thiếu mã hoặc mã sai → trang khôi phục; không nghe theo địa chỉ lạ trong query", async () => {
    for (const query of ["?error=access_denied", "?code=sai", "?code=sai&next=//evil.example"]) {
      const opened = await openCallback(`${ORIGIN}/auth/callback${query}`, new Browser());
      expect(opened).toEqual({ status: 303, location: "/recover?error=link" });
    }
  });

  it("Auth hỏng → 503, không báo liên kết hỏng", async () => {
    const { email } = await register();
    const { browser } = await post(recover, { email });
    const url = await openMail((await recoveryLinks(email))[0]);
    authDown();
    expect(await openCallback(url, browser)).toEqual({ status: 503, location: null });
    takeLog();
  }, 15_000);
});

describe("đổi mật khẩu", () => {
  const NEW = "mat-khau-moi-5";
  const change = (browser: Browser, currentPassword = PASSWORD, newPassword = NEW) =>
    post(changePassword, { currentPassword, newPassword }, { browser });
  const sessions = async (id: string) => (await admin`select 1 from auth.sessions where user_id = ${id}`).length;

  it("đúng mật khẩu hiện tại → đổi, giữ phiên này, đăng xuất máy khác", async () => {
    const { email, id, browser } = await register();
    const other = (await post(signIn, { email, password: PASSWORD })).browser;
    const { status, json } = await change(browser);
    expect({ status, data: json.data }).toEqual({ status: 200, data: null });
    expect(await whoAmI(browser)).toBe(id);
    expect(await whoAmI(other)).toBeNull();
    expect(await sessions(id)).toBe(1);
    expect((await post(signIn, { email, password: PASSWORD })).status).toBe(401);
    expect((await post(signIn, { email, password: NEW })).status).toBe(200);
  });

  it("sai mật khẩu hiện tại → 422 ở trường currentPassword, không đổi gì, không để lại phiên thừa", async () => {
    const { email, id, browser } = await register();
    const other = (await post(signIn, { email, password: PASSWORD })).browser;
    const { status, json } = await change(browser, "sai-mat-khau");
    expect(status).toBe(422);
    expect(json.error.details.fields).toEqual({ currentPassword: ["Mật khẩu hiện tại không đúng."] });
    expect(await whoAmI(other)).toBe(id);
    // createUser cũng mở một phiên.
    const before = await sessions(id);
    const same = await change(browser, PASSWORD, PASSWORD);
    expect(same.status).toBe(422);
    expect(Object.keys(same.json.error.details.fields)).toEqual(["newPassword"]);
    expect(await sessions(id)).toBe(before);
    expect((await post(signIn, { email, password: PASSWORD })).status).toBe(200);
  });

  it.each(["", "ấ".repeat(30)])("mật khẩu mới sai quy tắc → 422 ở trường newPassword (%#)", async (password) => {
    const { browser } = await register();
    const { status, json } = await change(browser, PASSWORD, password);
    expect(status).toBe(422);
    expect(Object.keys(json.error.details.fields)).toEqual(["newPassword"]);
  });

  it("gọi thẳng Auth bằng token của phiên, thiếu hoặc sai mật khẩu hiện tại → bị từ chối", async () => {
    const { email, browser } = await register();
    expect(await directUpdate(browser, { password: NEW })).toEqual({ status: 400, code: "current_password_required" });
    const wrong = await directUpdate(browser, { password: NEW, current_password: "sai-mat-khau" });
    expect(wrong).toEqual({ status: 400, code: "current_password_invalid" });
    expect((await post(signIn, { email, password: PASSWORD })).status).toBe(200);
  });

  it("gọi thẳng Auth để đổi email không có hiệu lực ngay: nếu có, kẻ trộm sẽ khôi phục được bằng thư của họ", async () => {
    const { email, id, browser } = await register();
    await directUpdate(browser, { email: `trom-${randomUUID()}@example.test` });
    const [user] = await admin`select email from auth.users where id = ${id}`;
    expect(user.email).toBe(email);
  });

  it("Auth tự từ chối mật khẩu hiện tại (vừa đổi ở máy khác) → 422 ở trường currentPassword", async () => {
    const { browser } = await register();
    const real = fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
      init?.method === "PUT"
        ? Response.json({ code: 400, error_code: "current_password_invalid", msg: "x" }, { status: 400 })
        : real(url, init),
    );
    const { status, json } = await change(browser);
    expect(status).toBe(422);
    expect(Object.keys(json.error.details.fields)).toEqual(["currentPassword"]);
  });

  /** Auth thật, trừ những địa chỉ khớp `match`. */
  const stubPart = (match: string, status: number, body: object) => {
    const real = fetch;
    vi.stubGlobal("fetch", async (url: string | URL | Request, init?: RequestInit) =>
      String(url).includes(match) ? Response.json(body, { status }) : real(url, init),
    );
  };

  it("thử quá nhiều lần → 429 như đăng nhập", async () => {
    const { browser } = await register();
    stubPart("grant_type=password", 429, { code: 429, error_code: "over_request_rate_limit", msg: "x" });
    expect(await change(browser)).toMatchObject({ status: 429, json: failure("RATE_LIMITED") });
  });

  it("Auth chê mật khẩu yếu → 422 ở trường newPassword", async () => {
    const { browser } = await register();
    stubPart("/auth/v1/user", 422, { code: 422, error_code: "weak_password", msg: "x" });
    // Lời gọi đọc phiên cũng dùng địa chỉ này, nên chỉ chặn PUT.
    const stubbed = fetch;
    vi.unstubAllGlobals();
    const real = fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (init?.method === "PUT" ? stubbed : real)(url, init));
    const { status, json } = await change(browser);
    expect(status).toBe(422);
    expect(Object.keys(json.error.details.fields)).toEqual(["newPassword"]);
  });

  it("chưa đăng nhập → 401 UNAUTHENTICATED", async () => {
    expect(await change(new Browser())).toMatchObject({ status: 401, json: failure("UNAUTHENTICATED") });
  });
});

describe("proxy", () => {
  const visit = async (path: string, browser = new Browser()) => {
    const cookie = [...browser.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const response = await proxy(new NextRequest(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }));
    return { response, status: response.status, location: response.headers.get("location") };
  };
  const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

  it("chưa đăng nhập → /sign-in kèm trang muốn xem, không cần gọi Auth", async () => {
    authDown();
    const { status, location, response } = await visit("/tasks?view=week&q=a%26b");
    expect(status).toBe(307);
    const url = new URL(location!);
    expect(url.pathname).toBe("/sign-in");
    expect(url.searchParams.get("next")).toBe("/tasks?view=week&q=a%26b");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("đã đăng nhập thì qua, không cho lưu đệm; đã đăng xuất ở server thì về /sign-in và xóa cookie", async () => {
    const { browser } = await register();
    const inside = await visit("/today", browser);
    expect(passes(inside.response)).toBe(true);
    expect(inside.response.headers.get("cache-control")).toBe("no-store");
    const stolen = browser.copy();
    await post(signOut, undefined, { browser });
    const outside = await visit("/today", stolen);
    expect(new URL(outside.location!).pathname).toBe("/sign-in");
    expect(outside.response.headers.getSetCookie().some((line) => /Max-Age=0/i.test(line))).toBe(true);
  });

  it("token hết hạn: làm mới, gửi cookie mới cho cả trình duyệt lẫn trang", async () => {
    const { browser } = await register();
    expireToken(browser);
    const { response } = await visit("/today", browser);
    expect(passes(response)).toBe(true);
    const set = response.headers.getSetCookie();
    expect(set.length).toBeGreaterThan(0);
    for (const line of set) expect(line).toMatch(/HttpOnly/i);
    expect(response.headers.get("x-middleware-request-cookie")).toContain(set.at(-1)!.split(";")[0]);
  });

  it("Auth hỏng → 503, không đẩy về trang đăng nhập", async () => {
    const { browser } = await register();
    authDown();
    expect(await visit("/today", browser)).toMatchObject({ status: 503, location: null });
    takeLog();
  });

  it("phiên khôi phục quá một giờ mà chưa đặt mật khẩu: bị kết thúc ở server; còn trong giờ thì qua", async () => {
    const { email, id } = await register();
    const browser = await openRecovery(email);
    expect(passes((await visit("/today", browser)).response)).toBe(true);
    await admin`
      update auth.mfa_amr_claims set created_at = now() - interval '61 minutes', updated_at = now() - interval '61 minutes'
      where session_id in (select id from auth.sessions where user_id = ${id}) and authentication_method = 'recovery'`;
    expireToken(browser);
    const stolen = browser.copy();
    const { location, response } = await visit("/today", browser);
    expect(new URL(location!).pathname).toBe("/sign-in");
    expect(response.headers.getSetCookie().some((line) => /Max-Age=0/i.test(line))).toBe(true);
    expect(await whoAmI(stolen)).toBeNull();
  }, 15_000);

  it("mỗi lần mở trang chỉ gọi Auth một lần", async () => {
    const { browser } = await register();
    const urls = slowAuth(0);
    await visit("/today", browser);
    expect(urls).toHaveLength(1);
  });

  it("Auth chậm quá 5 giây → 503, không xóa cookie; lần sau vẫn đăng nhập dù token cũ đã được đổi", async () => {
    const { browser, id } = await register();
    expireToken(browser);
    slowAuth(6000);
    const started = performance.now();
    const { status, response } = await visit("/today", browser);
    expect(status).toBe(503);
    expect(performance.now() - started).toBeLessThan(5800);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(takeLog()).toContain("[auth]");
    vi.unstubAllGlobals();
    // Quá 10 giây Auth cho dùng lại token vừa đổi, để chắc rằng không phải nhờ khoảng đó.
    await new Promise((done) => setTimeout(done, 11_000));
    expect(passes((await visit("/today", browser)).response)).toBe(true);
    expect(await whoAmI(browser)).toBe(id);
  }, 30_000);

  it("Auth tắt và token hết hạn → 503 trong khoảng 5 giây", async () => {
    const { browser } = await register();
    expireToken(browser);
    authDown();
    const started = performance.now();
    expect((await visit("/today", browser)).status).toBe(503);
    expect(performance.now() - started).toBeLessThan(5800);
    takeLog();
  }, 40_000);

  it("trang đăng nhập, API và file tĩnh không bị chuyển hướng", async () => {
    for (const path of ["/sign-in?next=/today", "/recover", "/reset", "/auth/callback"]) {
      expect(passes((await visit(path)).response), path).toBe(true);
    }
    const runs = (url: string) => proxyMatches({ config: proxyConfig, nextConfig: {}, url });
    for (const url of ["/api", "/api/v1/tasks", "/_next/static/a.js", "/_next/image", "/scene-dark.svg", "/favicon.ico"]) {
      expect(runs(url), url).toBe(false);
    }
    for (const url of ["/", "/today", "/apiary", "/documents/bai.giang"]) expect(runs(url), url).toBe(true);
  });
});

describe("requireUser", () => {
  it("trả mã và email; server component không ghi được cookie vẫn chạy", async () => {
    const { browser, id, email } = await register();
    browser.readOnly = true;
    expect(await inBrowser(browser, requireUser)).toEqual({ id, email });
  });

  it("không có phiên → chuyển về /sign-in; Auth hỏng → lỗi, không chuyển", async () => {
    await expect(inBrowser(new Browser(), requireUser)).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in"),
    });
    const { browser } = await register();
    authDown();
    const error = await inBrowser(browser, requireUser).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "AuthRetryableFetchError" });
  });

  it("phiên đã đăng xuất ở server, trong server component → /sign-in chứ không phải lỗi ghi cookie", async () => {
    const { browser } = await register();
    const copy = browser.copy();
    await post(signOut, undefined, { browser });
    copy.readOnly = true;
    await expect(inBrowser(copy, requireUser)).rejects.toMatchObject({ digest: expect.stringContaining("/sign-in") });
  });
});

it("sai mật khẩu 10 lần trong 15 phút thì tài khoản đó bị chặn tạm, kể cả khi lần sau gõ đúng; tài khoản khác không sao", async () => {
  const { email } = await register(), other = await register();
  for (let i = 0; i < 10; i++) expect((await post(signIn, { email, password: "sai-mat-khau-1" })).status).toBe(401);
  expect((await post(signIn, { email, password: PASSWORD })).status).toBe(429);
  expect((await post(signIn, { email: other.email, password: PASSWORD })).status).toBe(200);
}, 30_000);
