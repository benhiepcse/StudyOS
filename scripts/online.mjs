// Cài và sao lưu app trên mạng. Chỉ chủ app chạy, trên máy của mình. Hướng dẫn: docs/deployment/len-mang.md.
//   npm run online:setup            tạo bảng trên Supabase, đặt mật khẩu cho app, ghi file .env.vercel
//   npm run online:setup            chạy lại sau khi có địa chỉ web (APP_URL trong .env.owner) để bật việc nhắc mỗi phút
//   npm run online:backup           chép dữ liệu và file về Documents\StudyOS - sao luu
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

function fail(message) {
  console.error(message);
  process.exit(1);
}
const read = (file) => (existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {});

const owner = read(".env.owner");
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "DB_URL"]) {
  if (!owner[name]) fail(`File .env.owner thiếu ${name}. Cách tạo: docs/deployment/len-mang.md.`);
}
let db;
try {
  db = new URL(owner.DB_URL);
} catch {
  fail("DB_URL không đúng dạng. Mật khẩu có ký tự đặc biệt thì đặt lại mật khẩu chỉ gồm chữ và số.");
}
const ref = db.username.split(".")[1];
if (!ref || db.port !== "5432") fail('DB_URL phải là chuỗi "Session pooler" (cổng 5432) lấy ở nút Connect trên Supabase.');

const command = process.argv[2];
if (command === "setup") await setup();
else if (command === "backup") await backup();
else fail("Chạy qua npm run online:setup hoặc npm run online:backup.");

async function setup() {
  console.log(`Nơi tác động: APP THẬT, dự án ${ref}`);
  const push = spawnSync("npx", ["supabase", "db", "push", `--remote="${owner.DB_URL}"`], { stdio: "inherit", shell: true });
  if (push.status !== 0) fail("Chưa tạo được bảng. Chưa có gì khác thay đổi.");

  // Chạy lại không được đổi khóa: đổi TOKEN_SECRET làm hỏng mọi mã mời đã gửi.
  const old = read(".env.vercel");
  const secret = () => randomBytes(32).toString("hex");
  const jobs = old.JOBS_SECRET ?? secret(), token = old.TOKEN_SECRET ?? secret();
  const password = (url) => (url ? decodeURIComponent(new URL(url).password) : randomBytes(24).toString("base64url"));
  const roles = { app_runtime: password(old.DATABASE_URL), app_worker: password(old.WORKER_DATABASE_URL) };
  /** Cổng 6543: mỗi transaction mượn một kết nối, hợp với Vercel. */
  const urlOf = (role) => Object.assign(new URL(db), { username: `${role}.${ref}`, password: roles[role], port: "6543" }).href;

  const sql = postgres(owner.DB_URL, { max: 1, onnotice: () => {} });
  try {
    for (const [role, value] of Object.entries(roles)) await sql.unsafe(`alter role ${role} with password '${value}'`);
    writeFileSync(".env.vercel", [
      `NEXT_PUBLIC_SUPABASE_URL=${owner.NEXT_PUBLIC_SUPABASE_URL}`,
      `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${owner.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
      `SUPABASE_SECRET_KEY=${owner.SUPABASE_SECRET_KEY}`,
      `DATABASE_URL=${urlOf("app_runtime")}`,
      `WORKER_DATABASE_URL=${urlOf("app_worker")}`,
      `JOBS_SECRET=${jobs}`,
      `TOKEN_SECRET=${token}`,
      "CLIENT_IP_HEADER=x-real-ip",
      "",
    ].join("\n"));
    console.log("Đã ghi file .env.vercel: dán toàn bộ vào phần Environment Variables của Vercel. Không gửi cho ai.");
    if (!owner.APP_URL) return console.log("Chưa bật việc nhắc mỗi phút. Có địa chỉ web rồi thì thêm APP_URL vào .env.owner và chạy lại lệnh này.");
    const target = new URL("/api/internal/jobs", owner.APP_URL).href;
    if (!target.startsWith("https://") || target.includes("'")) fail("APP_URL phải là địa chỉ https của web.");
    await sql`create extension if not exists pg_cron`;
    await sql`create extension if not exists pg_net`;
    // Khóa nằm trong Vault, không nằm trong câu lệnh mà Cron lưu lại.
    await sql`delete from vault.secrets where name = 'jobs_secret'`;
    await sql`select vault.create_secret(${jobs}, 'jobs_secret')`;
    await sql.unsafe(`select cron.schedule('studyos-jobs', '* * * * *', $job$
      select net.http_post(url := '${target}', timeout_milliseconds := 30000,
        headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'jobs_secret')))
    $job$)`);
    // Lịch sử chạy của Cron mỗi phút một dòng: giữ một ngày, để không ăn hết 500 MB.
    await sql`select cron.schedule('studyos-cron-history', '0 3 * * *', $job$ delete from cron.job_run_details where end_time < now() - interval '1 day' $job$)`;
    console.log(`Đã bật: mỗi phút Supabase gọi ${target}`);
  } finally {
    await sql.end();
  }
}

async function backup() {
  const now = new Date().toLocaleString("sv-SE").slice(0, 16).replace(" ", "-").replace(":", "");
  const folder = join(homedir(), "Documents", "StudyOS - sao luu", "online", now);
  mkdirSync(folder, { recursive: true });

  // pg_dump lấy từ container database trên máy (cùng phiên bản); Docker phải đang mở. Mật khẩu đi qua biến môi trường.
  const url = new URL(db), password = decodeURIComponent(url.password);
  url.password = "";
  const out = openSync(join(folder, "du-lieu.dump"), "w");
  const dump = spawnSync("docker", ["exec", "-e", "PGPASSWORD", "supabase_db_studyos", "pg_dump", "-Fc", "-n", "app", "-n", "auth", "-d", url.href], {
    stdio: ["ignore", out, "inherit"], env: { ...process.env, PGPASSWORD: password },
  });
  closeSync(out);
  if (dump.status !== 0) fail("Chưa sao lưu được dữ liệu. Kiểm tra Docker đã mở và mạng.");

  const bucket = createClient(owner.NEXT_PUBLIC_SUPABASE_URL, owner.SUPABASE_SECRET_KEY, { auth: { persistSession: false } }).storage.from("hub-files");
  mkdirSync(join(folder, "file"), { recursive: true });
  let count = 0;
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list("", { limit: 100, offset });
    if (error) fail(`Chưa sao lưu được file: ${error.message}`);
    for (const { name } of data) {
      const file = await bucket.download(name);
      if (file.error) fail(`Chưa tải được một file: ${file.error.message}`);
      writeFileSync(join(folder, "file", name), Buffer.from(await file.data.arrayBuffer()));
      count++;
    }
    if (data.length < 100) break;
  }
  console.log(`Đã sao lưu dữ liệu và ${count} file vào ${folder}`);
}
