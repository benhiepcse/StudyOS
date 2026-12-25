import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

// Windows cần khoảng 2 giây để từ chối kết nối tới một cổng không mở.
vi.setConfig({ testTimeout: 20_000 });

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Chạy scripts/db.mjs thật, với docker và supabase giả (fake-docker.mjs): không chạm vào Docker của máy. */
function run(command: string, world: { running?: string[]; network?: "ok" | "open" | "missing" | "no-docker"; probe?: "ok" | "exposed"; stack?: "ok" | "exposed"; stop?: "ok" | "fails" | "partial" }) {
  const result = spawnSync(process.execPath, ["--import", new URL("./fake-docker.mjs", import.meta.url).href, file("../../scripts/db.mjs"), command], {
    encoding: "utf8",
    cwd: tmpdir(), // script phải chạy đúng dự án này dù được gọi từ thư mục nào
    env: { ...process.env, SUPABASE_WORKDIR: tmpdir(), SUPABASE_PROJECT_ID: "khac", FAKE_WORLD: JSON.stringify(world) },
  });
  return { status: result.status, message: result.stderr, calls: result.stdout };
}

const STACK = ["supabase_db_studyos", "supabase_kong_studyos"];

it("db:start đặt mật khẩu local cho cả hai vai trò đăng nhập", () => {
  const { status, calls } = run("start", { running: STACK });
  expect(status).toBe(0);
  for (const role of ["app_runtime", "app_worker"]) expect(calls).toContain(`alter role ${role} with password '${role}_local'`);
});

describe("db:start khi container thử cho thấy cổng bị lộ", () => {
  it("không khởi động; không có stack nào chạy thì không dừng gì", () => {
    const { status, message, calls } = run("start", { probe: "exposed" });
    expect(status).toBe(1);
    expect(message).toContain("Không khởi động Supabase");
    expect(calls).not.toContain("supabase start");
    expect(calls).not.toContain("supabase stop");
  });

  it("dừng stack đang chạy nếu nó cũng bị lộ, và nói rõ", () => {
    const { status, message, calls } = run("start", { probe: "exposed", stack: "exposed", running: STACK });
    expect(status).toBe(1);
    expect(message).toContain("Không khởi động Supabase");
    expect(message).toContain("Đã dừng Supabase");
    expect(calls).toContain("supabase stop");
    expect(calls).not.toContain("supabase start");
  });

  it("giữ stack đang chạy an toàn, và nêu tên container", () => {
    const { status, message, calls } = run("start", { probe: "exposed", running: STACK });
    expect(status).toBe(1);
    for (const name of STACK) expect(message).toContain(name);
    expect(message).toContain("giữ nguyên");
    expect(calls).not.toContain("supabase stop");
  });
});

describe("db:start khi stack thật bị lộ", () => {
  it("dừng được thì báo đã dừng", () => {
    const { status, message } = run("start", { stack: "exposed", running: STACK });
    expect(status).toBe(1);
    expect(message).toContain("Đã dừng Supabase");
  });

  it.each(["fails", "partial"] as const)("lệnh dừng không trọn vẹn (%s) → không nói đã dừng, nêu tên container còn chạy", (stop) => {
    const { status, message } = run("start", { stack: "exposed", running: STACK, stop });
    expect(status).toBe(1);
    expect(message).not.toContain("Đã dừng");
    expect(message).toContain("KHÔNG dừng được");
    expect(message).toContain("supabase_db_studyos");
  });
});

describe("db:start khi mạng Docker không dùng được", () => {
  it.each([
    ["open", "không giới hạn ở 127.0.0.1"],
    ["missing", "Không tạo được mạng"],
  ] as const)("%s → vẫn dừng stack đang bị lộ và nói rõ", (network, reason) => {
    const { status, message, calls } = run("start", { network, stack: "exposed", running: STACK });
    expect(status).toBe(1);
    expect(message).toContain(reason);
    expect(message).toContain("Đã dừng Supabase");
    expect(calls).not.toContain("supabase start");
  });

  it("Docker chưa chạy → nói là chưa biết Supabase có đang chạy không", () => {
    const { status, message } = run("start", { network: "no-docker" });
    expect(status).toBe(1);
    expect(message).toContain("Docker chưa chạy");
    expect(message).toContain("chưa biết Supabase có đang chạy không");
  });
});

describe("db:stop", () => {
  it("dừng hết thì thoát 0", () => {
    expect(run("stop", { running: STACK })).toMatchObject({ status: 0, message: "" });
  });

  it.each(["fails", "partial"] as const)("còn container chạy (%s) → thoát 1 và nêu tên", (stop) => {
    const { status, message } = run("stop", { running: STACK, stop });
    expect(status).toBe(1);
    expect(message).toContain("supabase_db_studyos");
  });
});

it("lệnh supabase luôn nhắm đúng dự án này, dù biến môi trường và thư mục trỏ nơi khác", () => {
  const { calls } = run("stop", { running: STACK });
  expect(calls).toContain(`supabase stop --network-id studyos-loopback @ ${file("../../")} ${file("../../")} studyos`);
});

it("chỉ hỏi container của dự án này", () => {
  const { calls } = run("start", { probe: "exposed", stack: "exposed", running: STACK });
  const listed = calls.split("\n").filter((line) => line.startsWith("docker ps"));
  expect(listed.length).toBeGreaterThan(0);
  for (const line of listed) expect(line).toContain("label=com.supabase.cli.project=studyos");
});
