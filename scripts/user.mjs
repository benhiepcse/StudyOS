// Cấp tài khoản cho người dùng. Chỉ chủ app chạy, trên máy của mình; app không có trang hay API nào làm việc này.
// Hướng dẫn: docs/deployment/auth.md. npm gọi script này từ thư mục gốc của dự án:
//   npm run user:create[:live] -- <tên tài khoản hoặc email> "<tên hiển thị>" | npm run user:reset-password[:live] -- <tên tài khoản hoặc email>
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";
import { accountLabel, addressOf, minPassword } from "../src/shared/auth/account.ts";
import { passwordForAuth } from "../src/shared/auth/password.ts";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [mode, command, rawEmail = "", rawName = "", ...extra] = process.argv.slice(2);
if (mode !== "local" && mode !== "live") fail("Chạy qua npm run user:create:live hoặc npm run user:reset-password:live.");
const live = mode === "live";
const suffix = live ? ":live" : "";
const envName = live ? ".env.owner" : ".env.local";

// Chỉ dùng giá trị trong file, không dùng biến còn sót trong cửa sổ lệnh: chúng có thể trỏ sang dự án khác.
let env;
try {
  env = parseEnv(readFileSync(envName, "utf8"));
} catch {
  fail(`Không đọc được file ${envName} trong thư mục dự án. Cách tạo: docs/deployment/auth.md.`);
}
const { NEXT_PUBLIC_SUPABASE_URL: url = "", SUPABASE_SECRET_KEY: key } = env;
if (!URL.canParse(url) || !key) fail(`File ${envName} thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SECRET_KEY.`);

const { protocol, hostname, host } = new URL(url);
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(hostname);
if (live && loopback) fail(`File ${envName} đang trỏ về bản thử trên máy này (${host}), không phải app thật.`);
if (live && protocol !== "https:") fail(`Địa chỉ trong ${envName} phải bắt đầu bằng https://.`);
if (!live && !loopback) {
  fail(`File ${envName} đang trỏ về ${host}, không phải bản thử trên máy này. Với app thật, dùng npm run user:create:live.`);
}
console.log(`Nơi tác động: ${live ? "APP THẬT" : "BẢN THỬ TRÊN MÁY NÀY"} (${host}), theo file ${envName}`);

const USAGE = `Dùng:
  npm run user:create${suffix} -- <tên tài khoản hoặc email> "<tên hiển thị>"
  npm run user:reset-password${suffix} -- <tên tài khoản hoặc email>`;
const email = addressOf(rawEmail), shown = accountLabel(email);
const name = rawName.trim();
const creating = command === "create";
if (!creating && command !== "reset-password") fail(USAGE);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || extra.length) fail(USAGE);
if (creating ? !name || [...name].length > 80 : name) {
  fail(`${USAGE}\nTên hiển thị dài từ 1 đến 80 ký tự, đặt trong ngoặc kép.`);
}

const { admin } = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }) },
}).auth;

/** Bốn nhóm năm ký tự, khoảng 99 bit. Bỏ những chữ dễ đọc nhầm (0/o, 1/i/l) vì có người phải gõ lại. */
function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const group = () => Array.from({ length: 5 }, () => letters[randomInt(letters.length)]).join("");
  return Array.from({ length: 4 }, group).join("-");
}

/** Auth không có lệnh tìm theo email, nên đọc lần lượt từng trang. */
async function findUser() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 1000 });
    if (error) return { error };
    const user = data.users.find((candidate) => candidate.email === email);
    if (user || data.users.length === 0) return { user };
  }
}

/** Hỏi mật khẩu mà không hiện chữ. Nó không bao giờ là tham số của lệnh, vì lệnh được lưu trong lịch sử. */
async function askPassword() {
  process.stdout.write("Mật khẩu (Enter để app tự tạo): ");
  const quiet = Object.assign(createInterface({ input: process.stdin, output: process.stdout, terminal: true }), { _writeToOutput() {} });
  const typed = await new Promise((done) => { quiet.once("line", done); quiet.once("close", () => done("")); });
  quiet.close();
  console.log();
  if (Buffer.byteLength(typed) > 72) fail("Mật khẩu dài quá 72 byte. Không có gì thay đổi.");
  return typed;
}

const chosen = process.stdin.isTTY ? await askPassword() : "";
if (chosen && chosen.length < minPassword(url)) fail(`Mật khẩu cần ít nhất ${minPassword(url)} ký tự. Không có gì thay đổi.`);
// Khóa trộn của app trên mạng nằm trong file mà `online:setup` đã ghi; bản trên máy không trộn.
const secret = live ? (existsSync(".env.vercel") ? parseEnv(readFileSync(".env.vercel", "utf8")).TOKEN_SECRET : undefined) : null;
const password = passwordForAuth(chosen || temporaryPassword(), secret);
let error;
if (creating) {
  ({ error } = await admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } }));
  if (error?.code === "email_exists") fail(`${shown} đã có tài khoản. Không có gì thay đổi.`);
} else {
  const found = await findUser();
  if (!found.error && !found.user) fail(`Chưa có tài khoản ${shown}. Không có gì thay đổi.`);
  // Auth hủy mọi phiên của người dùng khi mật khẩu được đặt lại theo cách này.
  error = found.error ?? (await admin.updateUserById(found.user.id, { password })).error;
}
if (error && (!error.status || error.status >= 500)) {
  fail(`Không nhận được câu trả lời từ ${host}. Không chắc lệnh đã có tác dụng hay chưa.
Kiểm tra mạng rồi chạy: npm run user:reset-password${suffix} -- ${shown}
Lệnh đó in một mật khẩu mới chắc chắn đúng. Nếu nó báo chưa có tài khoản thì chạy lại lệnh tạo.`);
}
if (error) fail(`${host} từ chối: ${error.status} ${error.code ?? error.name}. Không có gì thay đổi.`);

console.log(`${creating ? "Đã tạo tài khoản" : "Đã đặt lại mật khẩu và đăng xuất mọi máy của"} ${shown}`);
if (!chosen) console.log(`Mật khẩu tạm: ${password}
Mật khẩu này chỉ hiện một lần và không được lưu ở đâu. Gửi riêng cho người dùng; họ có thể tự đổi sau khi đăng nhập.`);
