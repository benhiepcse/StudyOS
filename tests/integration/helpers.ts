import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServerClient } from "@supabase/ssr";
import postgres from "postgres";
import { closeDb } from "@/shared/db/client";

const envFile = fileURLToPath(new URL("../../.env.local", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Test tích hợp thiếu biến ${name}. Điền .env.local theo .env.example.`);
  return value;
}

/** Test tạo và xóa người dùng, nên chỉ được chạm vào Supabase ở máy này. */
export function localEnv(name: string): string {
  const value = env(name);
  if (!["127.0.0.1", "localhost"].includes(new URL(value).hostname)) {
    throw new Error(`${name} không trỏ về máy này. Test tích hợp chỉ chạy với Supabase local.`);
  }
  return value;
}

const authUrl = `${localEnv("NEXT_PUBLIC_SUPABASE_URL")}/auth/v1`;
const secretKey = env("SUPABASE_SECRET_KEY");
export const runtimeUrl = localEnv("DATABASE_URL");

/** Kết nối superuser, chỉ để dựng và soi dữ liệu trong test. Ứng dụng không bao giờ dùng. */
export const admin = postgres(localEnv("TEST_ADMIN_DATABASE_URL"), { max: 2, onnotice: () => {} });

try {
  const health = await fetch(`${authUrl}/health`, { signal: AbortSignal.timeout(5000) });
  if (!health.ok) throw new Error(`Auth trả ${health.status}`);
  await admin`select 1`;
} catch (cause) {
  throw new Error("Supabase local chưa chạy. Mở Docker Desktop rồi chạy: npm run db:start", { cause });
}

async function auth<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${authUrl}${path}`, {
    method: "POST",
    headers: { apikey: secretKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Auth ${path} trả ${response.status}: ${await response.text()}`);
  return (await response.json()) as T;
}

const created: string[] = [];

export async function createUser(
  options: { email?: string; password?: string; metadata?: Record<string, unknown> } = {},
): Promise<{ id: string; accessToken: string; refreshToken: string }> {
  const email = options.email ?? `test-${randomUUID()}@example.test`;
  const password = options.password ?? randomUUID();
  const { id } = await auth<{ id: string }>("/admin/users", {
    email,
    password,
    email_confirm: true,
    user_metadata: options.metadata ?? {},
  });
  created.push(id);
  const session = await auth<{ access_token: string; refresh_token: string }>("/token?grant_type=password", { email, password });
  return { id, accessToken: session.access_token, refreshToken: session.refresh_token };
}

/** Tài khoản không đăng nhập được, tạo thẳng trong database nên nhanh. Đủ cho test chỉ cần mã người dùng. */
export async function createProfiles(names: string[]): Promise<string[]> {
  const users = names.map((name) => ({ id: randomUUID(), raw_user_meta_data: admin.json({ display_name: name }) }));
  created.push(...users.map(({ id }) => id));
  for (const user of users) await admin`insert into auth.users ${admin(user)}`;
  return users.map(({ id }) => id);
}

/** Cookie phiên thật của người dùng, đúng dạng mà @supabase/ssr ghi vào trình duyệt. */
export async function sessionCookies(user: { accessToken: string; refreshToken: string }): Promise<Map<string, string>> {
  const jar = new Map<string, string>();
  const client = createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await client.auth.setSession({ access_token: user.accessToken, refresh_token: user.refreshToken });
  if (error) throw error;
  return jar;
}

type Mail = { ID: string; To: { Address: string }[] };
/** Các liên kết khôi phục trong hộp thư của Supabase local, chờ tối đa 5 giây. */
export async function recoveryLinks(email: string): Promise<string[]> {
  for (let i = 0; i < 50; i++) {
    const found = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const { messages } = (await found.json()) as { messages: Mail[] };
    if (messages.length) {
      return Promise.all(
        messages.map(async ({ ID }) => {
          const { HTML } = await (await fetch(`http://127.0.0.1:54324/api/v1/message/${ID}`)).json();
          return /href="([^"]*\/verify[^"]*)"/.exec(HTML)![1].replaceAll("&amp;", "&");
        }),
      );
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error("Không thấy thư khôi phục.");
}

/**
 * `hold` giữ một khóa; từng lệnh chỉ được bắt đầu khi lệnh trước đã đứng chờ, rồi mới thả khóa. Vì vậy các lệnh chắc chắn
 * chồng nhau, và đi tiếp theo đúng thứ tự của `runs`. Lệnh nào không chờ thì test hỏng. Tối đa 5 lệnh, bằng số kết nối
 * của withActor. `last` chạy ngay trước khi thả.
 */
export async function queued<T>(
  hold: (tx: postgres.TransactionSql) => PromiseLike<unknown>,
  runs: (() => Promise<T>)[],
  last?: (tx: postgres.TransactionSql) => PromiseLike<unknown>,
): Promise<T[]> {
  const pending: Promise<T>[] = [];
  await admin.begin(async (tx) => {
    await hold(tx);
    for (const run of runs) {
      const answer = run();
      answer.catch(() => {}); // lỗi được ném ở Promise.all bên dưới
      pending.push(answer);
      const until = Date.now() + 5000;
      while ((await behind(tx)) < pending.length) {
        if (Date.now() > until) throw new Error(`Lệnh thứ ${pending.length} không chờ khóa.`);
        await new Promise((done) => setTimeout(done, 20));
      }
    }
    await last?.(tx);
  });
  return Promise.all(pending);
}

/**
 * Số phiên đang chờ transaction này, kể cả chờ qua một phiên khác. Database dùng chung nên không đếm mọi khóa đang chờ.
 * Không đọc pg_stat_activity: trong một transaction nó giữ bản chụp cũ, không thấy kết nối mới mở.
 */
async function behind(tx: postgres.TransactionSql): Promise<number> {
  const [{ count }] = await tx`
    with recursive line (pid) as (
      select pg_backend_pid()
      union select w.pid from pg_locks w, line where not w.granted and line.pid = any (pg_blocking_pids(w.pid))
    ) select count(*)::int - 1 as count from line`;
  return count;
}

/** Xóa người dùng test. Test Playwright gọi hàm này trong `afterAll`: nhiều file chạy chung một tiến trình nên không được đóng kết nối. */
export async function removeUsers(): Promise<void> {
  if (!created.length) return;
  const users = created.splice(0);
  // Hub không thuộc về ai nên không mất theo tài khoản. Xóa trước, khi còn biết Hub nào do người dùng test tạo.
  const hubs = await admin`delete from app.hubs where created_by = any(${users}::uuid[]) returning id`;
  await admin`
    delete from app.jobs where job_type in ('purge_hub', 'close_vote', 'purge_hub_task') and payload ->> 'hubId' = any(${hubs.map(({ id }) => id)}::text[])`;
  await admin`delete from auth.users where id = any(${users}::uuid[])`;
}

/** Gọi trong `afterAll` của Vitest: xóa người dùng test và đóng mọi kết nối để tiến trình thoát được. */
export async function cleanup(): Promise<void> {
  await removeUsers();
  await Promise.all([admin.end({ timeout: 5 }), closeDb()]);
}
