// Tạo một tài khoản có sẵn dữ liệu mẫu để xem thử app, chỉ trên bản thử ở máy này:
//   npm run demo:create      báo nếu tài khoản demo đã có, không thay đổi gì
//   npm run demo:reset       xóa tài khoản demo cùng mọi thứ trong đó rồi tạo lại, ngày tháng tính từ hôm nay
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";

const EMAIL = "demo@example.test"; // .test không bao giờ là tên miền thật
const reset = process.argv[2] === "reset";

function fail(message) {
  console.error(message);
  process.exit(1);
}

let env;
try {
  env = parseEnv(readFileSync(".env.local", "utf8"));
} catch {
  fail("Không đọc được file .env.local trong thư mục dự án. Cách tạo: xem .env.example.");
}
// Cả Auth lẫn database đều phải ở máy này: script xóa tài khoản, và ghi thẳng vào database.
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "DATABASE_URL"]) {
  const url = env[name] ?? "";
  if (!URL.canParse(url) || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
    fail(`${name} trong .env.local không trỏ về máy này. Dữ liệu mẫu chỉ dành cho bản thử ở máy.`);
  }
}
if (!env.SUPABASE_SECRET_KEY) fail("File .env.local thiếu SUPABASE_SECRET_KEY.");
Object.assign(process.env, env);

// Dữ liệu đi qua chính các hàm mà API dùng, nên luôn đúng luật của app. Node chạy được TypeScript; chỉ cần chỉ cho nó
// tên "@/…" và tên file không có đuôi, vốn do Next và Vitest hiểu.
registerHooks({
  resolve(specifier, context, next) {
    const local = specifier.startsWith("@/")
      ? new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url)
      : /^\.\.?\//.test(specifier) && context.parentURL?.includes("/src/")
        ? new URL(`${specifier}.ts`, context.parentURL)
        : null;
    return local && existsSync(local) ? next(local.href, context) : next(specifier, context);
  },
});
const { closeDb, withActor } = await import("@/shared/db/client");
const { createSubject, createTopic } = await import("@/modules/academic/service");
const { addChecklistItem, createTask, transitionTask, updateChecklistItem, updateTask } = await import("@/modules/tasks/service");
const { createBlock } = await import("@/modules/calendar/service");
const { createEvent } = await import("@/modules/calendar/event-service");
const { createSeries, editSeries } = await import("@/modules/calendar/series-service");

const { admin } = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
}).auth;

const today = Temporal.Now.plainDateISO("Asia/Ho_Chi_Minh"); // múi giờ mặc định của hồ sơ mới
const day = (days) => String(today.add({ days }));
const at = (days, time) => ({ date: day(days), time });
const TERM = { startDate: day(-28), endDate: day(84), intervalWeeks: 1 };

async function seed(tx) {
  const semester = { newSemester: { name: "Học kỳ 1" } };
  const math = await createSubject(tx, { ...semester, name: "Toán cao cấp", color: "courses", notes: "Thi giữa kỳ 40%, cuối kỳ 60%." });
  const inTerm = { semesterId: math.semesterId };
  const code = await createSubject(tx, { ...inTerm, name: "Lập trình Python", color: "ai" });
  const english = await createSubject(tx, { ...inTerm, name: "Tiếng Anh", color: "goals" });
  const physics = await createSubject(tx, { ...inTerm, name: "Vật lý đại cương", color: "exams" });
  for (const name of ["Giới hạn và đạo hàm", "Tích phân", "Ma trận"]) await createTopic(tx, { subjectId: math.id, name });
  for (const name of ["Hàm và module", "Xử lý file"]) await createTopic(tx, { subjectId: code.id, name });

  const classes = (subject, sessions) =>
    createSeries(tx, {
      title: subject.name, kind: "class", subjectId: subject.id,
      sessions: sessions.map(([weekday, localStart, localEnd, location, intervalWeeks = 1]) =>
        ({ ...TERM, weekday, localStart, localEnd, location, intervalWeeks })),
    });
  const { series: [mathClass] } = await classes(math, [[1, "07:30", "09:30", "A2-301"], [4, "07:30", "09:30", "A2-301"]]);
  await classes(code, [[2, "13:00", "15:30", "Phòng máy 5"]]);
  await classes(english, [[3, "09:45", "11:15", "B1-204"], [5, "09:45", "11:15", "B1-204"]]);
  await classes(physics, [[4, "13:00", "15:00", "C-105"], [6, "08:00", "11:00", "Phòng thí nghiệm", 2]]);
  // Buổi Toán đầu tuần sau được dời sang chiều.
  const nextMonday = today.add({ days: 8 - today.dayOfWeek });
  await editSeries(tx, mathClass.id, {
    version: mathClass.version, scope: "one", occurrenceDate: String(nextMonday),
    patch: { start: { date: String(nextMonday), time: "15:30" }, end: { date: String(nextMonday), time: "17:30" }, location: "A2-105" },
  });

  await createEvent(tx, { title: "Thi giữa kỳ Toán cao cấp", kind: "exam", subjectId: math.id, start: at(12, "08:00"), end: at(12, "09:30"), location: "Hội trường A" });
  await createEvent(tx, { title: "Họp nhóm bài tập lớn", kind: "meeting", subjectId: code.id, start: at(1, "19:00"), end: at(1, "20:00"), location: "Thư viện, tầng 2" });
  await createEvent(tx, { title: "Đá bóng với lớp", kind: "other", start: at(3, "17:00"), end: at(3, "18:30") });

  // Hôm nay xong 1 trên 3.
  const done = async (task) => transitionTask(tx, task.id, task.version, "completed");
  await done(await createTask(tx, { title: "Đọc bài đọc hiểu số 4", subjectId: english.id, due: { date: day(0) }, estimatedMin: 30 }));
  let exercises = await createTask(tx, { title: "Làm bài tập đạo hàm 1–10", subjectId: math.id, priority: "high", due: { date: day(0), time: "21:00" }, estimatedMin: 90 });
  for (const title of ["Bài 1–4", "Bài 5–8", "Bài 9–10"]) exercises = await addChecklistItem(tx, exercises.id, title);
  exercises = await updateChecklistItem(tx, exercises.id, exercises.checklist[0].id, { checked: true });
  exercises = await updateTask(tx, exercises.id, exercises.version, { progressPct: 40, remainingMin: 55 });
  await transitionTask(tx, exercises.id, exercises.version, "in_progress");
  await createTask(tx, { title: "Gửi đề cương cho nhóm", subjectId: code.id, due: { date: day(0) }, estimatedMin: 20 });

  // Quá hạn, đang bị chặn, sắp tới, và đã xong hôm qua.
  await createTask(tx, { title: "Nộp báo cáo thí nghiệm 2", subjectId: physics.id, priority: "high", due: { date: day(-1), time: "17:00" }, estimatedMin: 60 });
  await done(await createTask(tx, { title: "Học 30 từ mới Unit 5", subjectId: english.id, due: { date: day(-1) }, estimatedMin: 25 }));
  const data = await createTask(tx, { title: "Vẽ biểu đồ số liệu", description: "Chờ bạn cùng nhóm gửi file số liệu.", subjectId: physics.id, due: { date: day(4) }, estimatedMin: 45 });
  await transitionTask(tx, data.id, data.version, "blocked");
  const project = await createTask(tx, { title: "Viết phần đọc file CSV", subjectId: code.id, priority: "high", due: { date: day(2) }, estimatedMin: 120 });
  const review = await createTask(tx, { title: "Ôn tập chương 1–3", subjectId: math.id, due: { date: day(10) }, estimatedMin: 240 });
  await createTask(tx, { title: "Viết đoạn văn 200 từ", subjectId: english.id, due: { date: day(5) }, estimatedMin: 60 });
  await createTask(tx, { title: "Đọc trước chương Điện trường", subjectId: physics.id, priority: "low", due: { date: day(6) } });

  // Inbox: ghi nhanh, chưa có môn hay hạn.
  for (const title of ["Mua vở kẻ ngang", "Hỏi thầy về đề tài cuối kỳ", "Tìm video giải thích ma trận"]) await createTask(tx, { title });

  const block = (task, days, start, end) => createBlock(tx, { taskId: task.id, start: at(days, start), end: at(days, end) });
  await block(exercises, 0, "16:00", "17:00");
  await block(project, 0, "20:00", "21:00");
  await block(project, 1, "19:30", "20:30"); // cố ý trùng buổi họp nhóm, để thấy cảnh báo
  await block(review, 2, "16:00", "17:30");
  await block(review, 5, "16:00", "17:30");
}

async function findDemo() {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 1000 });
    if (error) fail(`Không đọc được danh sách tài khoản (${error.message}). Supabase ở máy đã chạy chưa? npm run db:start`);
    const user = data.users.find((candidate) => candidate.email === EMAIL);
    if (user || data.users.length === 0) return user;
  }
}

const existing = await findDemo();
if (existing && !reset) {
  fail(`${EMAIL} đã có. Không có gì thay đổi.
Quên mật khẩu:            npm run user:reset-password -- ${EMAIL}
Xóa hết và làm lại từ đầu: npm run demo:reset`);
}
if (existing) {
  const { error } = await admin.deleteUser(existing.id);
  if (error) fail(`Không xóa được tài khoản demo cũ: ${error.message}`);
}

const letters = "abcdefghjkmnpqrstuvwxyz23456789";
const password = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join("");
const { data, error } = await admin.createUser({
  email: EMAIL, password, email_confirm: true, user_metadata: { display_name: "Minh Anh" },
});
if (error) fail(`Không tạo được tài khoản demo: ${error.message}`);
try {
  await withActor(data.user.id, seed);
} catch (cause) {
  await admin.deleteUser(data.user.id); // không để lại tài khoản trống mà lần chạy sau tưởng là đã xong
  console.error(cause);
  fail("Không tạo được dữ liệu mẫu. Database đã có đủ migration chưa? npx supabase migration up");
} finally {
  await closeDb();
}
console.log(`Đã tạo tài khoản demo cùng dữ liệu mẫu, chỉ trên máy này.
Email:    ${EMAIL}
Mật khẩu: ${password}`);
