import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { addressOf } from "@/shared/auth/account";
import { admin, cleanup } from "./helpers";

const SCRIPT = fileURLToPath(new URL("../../scripts/user.mjs", import.meta.url));
const AUTH = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
const emails: string[] = [];
const newEmail = () => {
  emails.push(`script-${randomUUID()}@example.test`);
  return emails.at(-1)!;
};
afterAll(async () => {
  await admin`delete from auth.users where email = any(${emails})`;
  await cleanup();
});

const URL_LOCAL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.SUPABASE_SECRET_KEY!;
const envText = (url: string, key = KEY) => `NEXT_PUBLIC_SUPABASE_URL=${url}\nSUPABASE_SECRET_KEY=${key}\n`;

/** Chạy script trong một thư mục riêng chỉ có các file .env cho trước, như npm chạy nó ở gốc dự án. */
function run(args: string[], files: Record<string, string> = { ".env.local": envText(URL_LOCAL) }, mode = "local") {
  const cwd = mkdtempSync(join(tmpdir(), "studyos-user-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
  // Biến còn sót trong cửa sổ lệnh trỏ đi nơi khác; script không được dùng chúng.
  const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "https://shell.invalid", SUPABASE_SECRET_KEY: "shell" };
  const result = spawnSync(process.execPath, [SCRIPT, mode, ...args], { encoding: "utf8", cwd, env });
  rmSync(cwd, { recursive: true });
  const passwords = [...result.stdout.matchAll(/^Mật khẩu tạm: (\S+)$/gm)].map((match) => match[1]);
  return { code: result.status, out: result.stdout + result.stderr, passwords };
}

const call = (path: string, init: RequestInit = {}) =>
  fetch(`${AUTH}${path}`, {
    ...init,
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "Content-Type": "application/json", ...init.headers },
  });
const signIn = (email: string, password: string) =>
  call("/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) });
const LOCAL = `BẢN THỬ TRÊN MÁY NÀY (${new URL(URL_LOCAL).host})`;
const row = async (email: string) => (await admin`select * from auth.users where email = ${email}`)[0];

describe("user:create", () => {
  it("tạo tài khoản đã xác nhận email, có tên; in một mật khẩu mạnh đúng một lần và đăng nhập được", async () => {
    const email = newEmail();
    const { code, out, passwords } = run(["create", email.toUpperCase(), "Lê Thị Bình"]);
    expect(code, out).toBe(0);
    expect(passwords).toHaveLength(1);
    expect(passwords[0].length).toBeGreaterThanOrEqual(20);
    expect(out.split(passwords[0])).toHaveLength(2);
    expect(out).not.toContain(KEY);
    expect(out).toContain(LOCAL);
    const [profile] = await admin`select display_name from app.profiles where id = ${(await row(email)).id}`;
    expect(profile.display_name).toBe("Lê Thị Bình");
    expect((await signIn(email, passwords[0])).status).toBe(200);
  });

  it("tạo bằng tên tài khoản: lệnh chỉ nhắc tới tên, và Auth lưu dưới địa chỉ riêng của app", async () => {
    const [name] = newEmail().split("@"), short = name!.slice(0, 30).replace(/-$/, ""), address = addressOf(short);
    try {
      const { code, out, passwords } = run(["create", short, "Bình"]);
      expect(code, out).toBe(0);
      expect(out).toContain(`Đã tạo tài khoản ${short}\n`);
      expect(out).not.toContain(address);
      expect((await signIn(address, passwords[0])).status).toBe(200);
    } finally {
      await admin`delete from auth.users where email = ${address}`;
    }
  });

  it("email đã có → báo rõ, không in mật khẩu, không đổi gì", async () => {
    const email = newEmail();
    const [password] = run(["create", email, "An"]).passwords;
    const before = await row(email);
    const { code, out, passwords } = run(["create", email, "Tên khác"]);
    expect(code).toBe(1);
    expect(out).toContain("đã có tài khoản");
    expect(out).toContain(LOCAL);
    expect(passwords).toEqual([]);
    expect(await row(email)).toEqual(before);
    expect((await signIn(email, password)).status).toBe(200);
  });

  it("thiếu hoặc sai tham số, thiếu khóa → báo lỗi, không tạo gì", async () => {
    const email = newEmail();
    for (const args of [[], ["create"], ["create", email], ["create", email, " "], ["create", "tên có dấu", "An"], ["create", email, "x".repeat(81)], ["create", email, "An", "thừa"], ["delete", email]]) {
      expect(run(args).code, args.join(" ")).toBe(1);
    }
    expect(await row(email)).toBeUndefined();
  });
});

describe("user:reset-password", () => {
  it("đặt mật khẩu tạm mới và đăng xuất mọi máy của người đó", async () => {
    const email = newEmail();
    const [old] = run(["create", email, "An"]).passwords;
    const { access_token, refresh_token } = await (await signIn(email, old)).json();
    const { code, out, passwords } = run(["reset-password", email]);
    expect(code, out).toBe(0);
    expect(passwords).toHaveLength(1);
    expect(passwords[0]).not.toBe(old);
    expect((await call("/user", { headers: { Authorization: `Bearer ${access_token}` } })).status).toBe(403);
    const refresh = { method: "POST", body: JSON.stringify({ refresh_token }) };
    expect((await call("/token?grant_type=refresh_token", refresh)).status).toBe(400);
    expect((await signIn(email, old)).status).toBe(400);
    expect((await signIn(email, passwords[0])).status).toBe(200);
  });

  it("email chưa có tài khoản → báo rõ, không in mật khẩu", () => {
    const { code, out, passwords } = run(["reset-password", `la-${randomUUID()}@example.test`]);
    expect({ code, passwords }).toEqual({ code: 1, passwords: [] });
    expect(out).toContain("Chưa có tài khoản");
    expect(out).toContain(LOCAL);
  });
});

describe("nơi tác động", () => {
  const email = `la-${randomUUID()}@example.test`;
  const LIVE = "https://studyos-live.invalid";

  it("bản live đọc .env.owner và ghi rõ APP THẬT; không chắc kết quả thì chỉ cách đặt lại mật khẩu", () => {
    const files = { ".env.local": envText(URL_LOCAL), ".env.owner": envText(LIVE, "sb_secret_x") };
    for (const args of [["create", email, "An"], ["reset-password", email]]) {
      const { code, out, passwords } = run(args, files, "live");
      expect({ code, passwords }).toEqual({ code: 1, passwords: [] });
      expect(out).toContain("APP THẬT (studyos-live.invalid)");
      expect(out.indexOf("APP THẬT")).toBeLessThan(out.indexOf("Không chắc"));
      expect(out).toContain("npm run user:reset-password:live");
      expect(out).not.toContain("sb_secret_x");
    }
  });

  it("file trỏ sai nơi so với lệnh → từ chối trước khi làm gì", async () => {
    const wrongLocal = run(["create", email, "An"], { ".env.local": envText(LIVE) });
    expect(wrongLocal.code).toBe(1);
    expect(wrongLocal.out).toContain("user:create:live");
    for (const url of [URL_LOCAL, "http://studyos-live.invalid"]) {
      const wrongLive = run(["create", email, "An"], { ".env.owner": envText(url) }, "live");
      expect(wrongLive.code).toBe(1);
      expect(wrongLive.out).toContain(".env.owner");
    }
    expect(await row(email)).toBeUndefined();
  });

  it("thiếu file hoặc thiếu khóa → nói đúng tên file đang dùng", () => {
    expect(run(["create", email, "An"], {}).out).toContain(".env.local");
    expect(run(["create", email, "An"], {}, "live").out).toContain(".env.owner");
    const out = run(["create", email, "An"], { ".env.owner": envText(LIVE, "") }, "live").out;
    expect(out).toContain("SUPABASE_SECRET_KEY");
    expect(out).toContain(".env.owner");
  });
});
