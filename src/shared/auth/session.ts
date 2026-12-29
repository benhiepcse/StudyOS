import { isIP } from "node:net";
import { createServerClient } from "@supabase/ssr";
import { type AuthError, AuthRetryableFetchError, isAuthSessionMissingError, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError } from "@/shared/http/errors";

// Lý do bình thường khiến một phiên không còn dùng được. `validation_failed` là refresh token sai dạng.
const SESSION_ENDED = [
  "bad_jwt",
  "invalid_jwt",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "user_banned",
  "validation_failed",
];

type SessionCookie = {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: boolean | "lax" | "strict" | "none";
  path?: string;
  maxAge?: number;
};
export type CookieStore = {
  getAll: () => { name: string; value: string }[];
  set: (name: string, value: string, options: SessionCookie) => unknown;
};

/**
 * Địa chỉ của người dùng, để Auth giới hạn theo từng người thay vì gộp mọi người vào địa chỉ của máy chủ này.
 * Chỉ đọc header mà proxy đứng trước ứng dụng tự ghi, khai báo ở CLIENT_IP_HEADER; không khai báo thì không gửi,
 * vì header nào client cũng giả được. Proxy thêm vào cuối danh sách, nên chỉ phần tử cuối đáng tin.
 */
function clientIp(from: Headers): string | undefined {
  const name = process.env.CLIENT_IP_HEADER;
  const ip = name && from.get(name)?.split(",").at(-1)?.trim();
  return ip && isIP(ip) ? ip : undefined;
}

type Answer = { body: string; status: number; headers: Headers };
const checks = new Map<string, Promise<Answer>>();
const checksUser = (input: RequestInfo | URL, init?: RequestInit) => (init?.method ?? "GET") === "GET" && /\/auth\/v1\/user$/.test(String(input));

/**
 * Mở một trang là khoảng mười yêu cầu cùng lúc với cùng một token. Chúng dùng chung một lần hỏi Auth, thay vì hỏi mười lần.
 * Không giữ lại gì: lần hỏi vừa có câu trả lời thì yêu cầu kế tiếp lại hỏi, nên phiên bị thu hồi vẫn hết hiệu lực ngay.
 */
async function sharedCheck(url: string, init: RequestInit, signal: AbortSignal): Promise<Response> {
  const headers = new Headers(init.headers), key = JSON.stringify([url, headers.get("authorization"), headers.get("apikey"), headers.get("sb-forwarded-for")]);
  let asking = checks.get(key);
  if (!asking) {
    // Hạn riêng: người đầu tiên bỏ đi không được làm hỏng câu trả lời của những người khác.
    asking = fetch(url, { ...init, signal: AbortSignal.timeout(API_LIMIT_MS) }).then(async (response) => ({ body: await response.text(), status: response.status, headers: response.headers }));
    checks.set(key, asking);
    const done = () => void checks.delete(key);
    asking.then(done, done);
  }
  const gone = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const { body, status, headers: got } = await Promise.race([asking, gone]);
  const kept = new Headers(got);
  for (const name of ["content-encoding", "content-length"]) kept.delete(name); // `body` đã được giải nén
  return new Response(body, { status, headers: kept });
}

/** Client Auth của một yêu cầu. Nơi duy nhất khai báo thuộc tính của cookie phiên. */
export function authClient(store: CookieStore, from: Headers, signal?: AbortSignal): SupabaseClient {
  const ip = clientIp(from);
  // Auth chỉ nhận địa chỉ chuyển tiếp khi đi kèm khóa bí mật.
  const key = ip ? process.env.SUPABASE_SECRET_KEY : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key!, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
    },
    // Mỗi liên kết trong thư mang mã của lần gửi đó, nên lần gửi lại bị Auth từ chối không làm hỏng thư đã gửi.
    auth: { experimental: { appendPkceFlowIdToRedirects: true } },
    global: {
      headers: ip ? { "Sb-Forwarded-For": ip } : {},
      fetch: (input, init) => {
        const any = AbortSignal.any([signal, init?.signal].filter((one) => one != null));
        return checksUser(input, init) ? sharedCheck(String(input), init!, any) : fetch(input, { ...init, signal: any });
      },
    },
  });
}

/**
 * Người dùng của phiên, hoặc `null` khi chưa đăng nhập. Token do dịch vụ Auth kiểm tra ở mỗi lần gọi, nên
 * cookie tự chế và phiên đã đăng xuất đều bị từ chối. Token hết hạn được làm mới và ghi lại qua `CookieStore`.
 */
export async function sessionUser(client: SupabaseClient): Promise<User | null> {
  const { data, error } = await client.auth.getUser();
  if (data.user) return data.user;
  // Chỉ coi là "chưa đăng nhập" khi Auth nói vậy. Auth hỏng hoặc quá tải là lỗi máy chủ:
  // trả 401 lúc đó sẽ bắt người dùng đăng nhập lại vô ích.
  if (!error || sessionEnded(error)) return null;
  if (![400, 401, 403].includes(error.status ?? 0)) throw error;
  // Lý do lạ, như sai khóa công khai, trông giống hệt mọi người cùng bị đăng xuất, nên phải để lại dấu vết.
  logAuth("từ chối phiên", error);
  return null;
}

/** Auth nói phiên này không còn, vì một lý do bình thường. */
export function sessionEnded(error: AuthError): boolean {
  return isAuthSessionMissingError(error) || SESSION_ENDED.includes(error.code ?? "");
}

/** Không ghi `message`: nó có thể mang email của người dùng. */
export function logAuth(what: string, error: AuthError): void {
  console.error(`[auth] ${what}: ${error.status} ${error.code ?? error.name}`);
}

/** Thời gian tối đa cho các lời gọi Auth của một yêu cầu API. */
export const API_LIMIT_MS = 8000;

/**
 * Bộ đệm cookie: ghi vào `store` chỉ khi gọi `commit`. Thư viện chỉ xóa cookie mà nó đọc thấy, nên cookie vừa ghi
 * cũng đọc lại được từ bộ đệm.
 */
export function bufferCookies(store: CookieStore): { buffer: CookieStore; commit: () => void } {
  const jar = new Map(store.getAll().map(({ name, value }) => [name, value]));
  const writes: Parameters<CookieStore["set"]>[] = [];
  return {
    buffer: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      set: (name, value, options) => {
        jar.set(name, value);
        writes.push([name, value, options]);
      },
    },
    commit: () => writes.forEach((write) => store.set(...write)),
  };
}

export type Limit = {
  /** Đưa cho `authClient`: hết giờ thì lời gọi đang chờ bị hủy và không lời gọi mới nào được gửi đi. */
  signal: AbortSignal;
  /** Bảo đảm còn ít nhất `ms`, cho một bước mà đã gửi đi thì phải biết kết quả. Đã hết giờ thì không có tác dụng. */
  atLeast: (ms: number) => void;
};

/**
 * Chạy `work` trong tối đa `ms`. Khi Auth không trả lời, thư viện tự thử lại đến khoảng 25 giây; quá hạn này thì
 * báo lỗi máy chủ và không đụng tới cookie. Token cũ vẫn dùng lại được, kể cả khi Auth đã kịp đổi nó, nên không
 * ai bị đăng xuất vì Auth chậm.
 */
export async function limited<T>(
  store: CookieStore,
  ms: number,
  work: (store: CookieStore, limit: Limit) => Promise<T>,
): Promise<T> {
  const { buffer, commit } = bufferCookies(store);
  const abort = new AbortController();
  let end = performance.now() + ms;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<true>((done) => {
    const check = () => {
      const left = end - performance.now();
      if (left > 0) timer = setTimeout(check, left);
      else done(true);
    };
    check();
  });
  const result = work(buffer, {
    signal: abort.signal,
    atLeast: (more) => {
      end = Math.max(end, performance.now() + more);
    },
  });
  const settled = result.then(
    () => false,
    () => false,
  );
  if (await Promise.race([settled, late])) {
    abort.abort();
    throw new AuthRetryableFetchError("Auth quá hạn", 0);
  }
  clearTimeout(timer);
  commit();
  return result;
}

const CLEANUP_MS = 2000;
/** Thời gian cần giữ lại cho tối đa hai việc dọn dẹp. */
export const CLEANUP_BUDGET_MS = 2 * CLEANUP_MS + 1000;

/**
 * Việc dọn dẹp sau khi mật khẩu đã đặt xong: tối đa 2 giây, lỗi chỉ ghi log. Trả về `true` nếu làm được. Quá
 * giờ thì cookie của nó bị bỏ.
 */
export async function cleanUp(
  what: string,
  store: CookieStore,
  work: (store: CookieStore, signal: AbortSignal) => Promise<{ error: AuthError | null }>,
): Promise<boolean> {
  try {
    const { error } = await limited(store, CLEANUP_MS, (buffer, { signal }) => work(buffer, signal));
    if (error) logAuth(what, error);
    return !error;
  } catch (error) {
    logAuth(what, error as AuthError);
    return false;
  }
}

const RECOVERY_SECONDS = 60 * 60;

/**
 * Phiên có mở bằng liên kết khôi phục không, và còn trong một giờ không. Đọc `amr` của token mà không gọi Auth, nên
 * chỉ dùng sau khi `sessionUser` của cùng client đã được Auth xác nhận token đó.
 */
export async function recoveryState(client: SupabaseClient): Promise<"none" | "open" | "expired"> {
  const { data, error } = await client.auth.getSession();
  // Token hết hạn mà Auth không cho làm mới thì chưa biết là phiên gì, nên không được coi là phiên thường.
  if (error && !sessionEnded(error)) throw error;
  const payload = data.session?.access_token.split(".")[1] ?? "";
  const { amr = [] } = JSON.parse(Buffer.from(payload, "base64url").toString() || "{}") as {
    amr?: { method: string; timestamp: number }[];
  };
  const entry = amr.find(({ method }) => method === "recovery");
  if (!entry) return "none";
  return entry.timestamp > Date.now() / 1000 - RECOVERY_SECONDS ? "open" : "expired";
}

/** Chạy `work` với phiên của yêu cầu đang xử lý. Chỉ gọi ở nơi được phép ghi cookie (route handler, server action). */
async function withSession<T>(work: (client: SupabaseClient) => Promise<T>): Promise<T> {
  // `headers()` chỉ cần khi có cấu hình địa chỉ người dùng.
  const from = process.env.CLIENT_IP_HEADER ? await headers() : new Headers();
  return limited(await cookies(), API_LIMIT_MS, (store, { signal }) => work(authClient(store, from, signal)));
}

/** Mã người dùng đang đăng nhập. */
export const getUserId = (): Promise<string | null> => withSession(async (client) => (await sessionUser(client))?.id ?? null);

/**
 * Token của phiên sau khi Auth xác nhận, và lúc nó hết hạn (giây Unix). Chỉ dùng cho /sync/token.
 * Phiên khôi phục bị từ chối: Auth cho nó đặt mật khẩu mà không cần mật khẩu cũ, nên token của nó không được rời server.
 */
export const accessToken = (): Promise<{ accessToken: string; expiresAt: number } | null> =>
  withSession(async (client) => {
    if (!(await sessionUser(client))) return null;
    if ((await recoveryState(client)) !== "none") throw new ApiError("FORBIDDEN", 403);
    const { session } = (await client.auth.getSession()).data;
    return session && { accessToken: session.access_token, expiresAt: session.expires_at! };
  });

/** Người đang đăng nhập, cho server component; chưa đăng nhập thì chuyển về trang đăng nhập. */
export async function requireUser(): Promise<{ id: string; email: string }> {
  const store = await cookies();
  // Server component không ghi được cookie; proxy.ts đã làm mới phiên trước khi trang chạy.
  const user = await sessionUser(authClient({ getAll: () => store.getAll(), set: () => {} }, await headers()));
  if (!user) redirect("/sign-in");
  return { id: user.id, email: user.email ?? "" };
}

/** Trả lời cho lần mở trang khi Auth không hoạt động: không phải "chưa đăng nhập", tải lại là thử lại. */
export function unavailable(): Response {
  return new Response("Có lỗi xảy ra. Thử lại sau ít phút.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
