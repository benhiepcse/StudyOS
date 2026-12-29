import { mkdirSync, statSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import type { SubjectDTO } from "../../src/modules/academic/service";
import { ARTICLES } from "../../src/modules/guide/definitions";
import type { PreviewDTO, StudyPlanDTO } from "../../src/modules/study-plan/domain";
import { START_SETTINGS, TEMPLATES } from "../../src/modules/study-plan/templates";
import { bodyOf } from "../../src/modules/notes/domain";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call } from "./data";
import { open } from "./shell";
import { inDays, term } from "./term";

// Not a test: takes the pictures of the guide, with made-up people whose accounts are removed afterwards.
// GUIDE_ONLY=task,lich takes only those.
//   GUIDE_SHOTS=1 npx playwright test e2e/guide-shots --project=chromium
test.skip(!process.env.GUIDE_SHOTS);
test.afterAll(removeUsers);
test.use({ timezoneId: "Asia/Ho_Chi_Minh", locale: "vi-VN", viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" } as never);

async function seed(page: Page) {
  const subject = (name: string, color: string, more: object) => call<SubjectDTO>(page, "POST", "/subjects", { name, color, ...more });
  const math = await subject("Toán cao cấp", "courses", { newSemester: { name: "Học kỳ 1" } }), term1 = { semesterId: math.semesterId };
  const code = await subject("Lập trình Python", "ai", term1), english = await subject("Tiếng Anh", "goals", term1), physics = await subject("Vật lý đại cương", "exams", term1);
  const outline = (one: SubjectDTO, text: string) => call(page, "POST", "/topics/paste", { subjectId: one.id, text });
  await outline(math, "Chương 1. Giới hạn và đạo hàm\n- Giới hạn hàm số\n- Quy tắc tính đạo hàm\n- Ứng dụng đạo hàm\nChương 2. Tích phân\n- Nguyên hàm\n- Tích phân từng phần\nChương 3. Ma trận\n- Phép toán trên ma trận\n- Định thức");
  await outline(physics, "Chương 1. Động học\n- Chuyển động thẳng\n- Chuyển động tròn\nChương 2. Động lực học\n- Ba định luật Newton\n- Lực ma sát\nChương 3. Năng lượng\n- Công và công suất\n- Bảo toàn năng lượng");
  const classes = (one: SubjectDTO, sessions: [number, string, string, string][]) => call(page, "POST", "/event-series", {
    title: one.name, kind: "class", subjectId: one.id,
    sessions: sessions.map(([weekday, localStart, localEnd, location]) => ({ weekday, localStart, localEnd, location, startDate: inDays(-28), endDate: inDays(84), intervalWeeks: 1 })),
  });
  await classes(math, [[1, "07:30", "09:30", "A2-301"], [4, "07:30", "09:30", "A2-301"]]);
  await classes(code, [[2, "13:00", "15:30", "Phòng máy 5"], [6, "09:00", "11:00", "Phòng máy 5"]]);
  await classes(english, [[3, "09:45", "11:15", "B1-204"], [5, "09:45", "11:15", "B1-204"], [0, "08:30", "10:00", "B1-204"]]);
  const at = (days: number, time: string) => ({ date: inDays(days), time });
  await call(page, "POST", "/events", { title: "Đá bóng với lớp", kind: "other", start: at(1, "17:00"), end: at(1, "18:30") });
  await call(page, "POST", "/exams", { subjectId: math.id, title: "Thi giữa kỳ", start: at(12, "08:00"), durationMin: 90, location: "Hội trường A" });
  await call(page, "POST", "/exams", { subjectId: physics.id, title: "Thi cuối kỳ", start: at(24, "13:30"), durationMin: 120, location: "C-105" });
  const task = (title: string, one: SubjectDTO | null, more: object) => call<TaskDTO>(page, "POST", "/tasks", { title, ...(one && { subjectId: one.id }), ...more });
  const drill = await task("Làm bài tập đạo hàm 1–10", math, { priority: "high", due: { date: inDays(0), time: "21:00" }, estimatedMin: 90 });
  await task("Gửi đề cương cho nhóm", code, { due: { date: inDays(0) }, estimatedMin: 20 });
  const csv = await task("Viết phần đọc file CSV", code, { priority: "high", due: { date: inDays(2) }, estimatedMin: 120 });
  const review = await task("Ôn tập chương 1–3", math, { due: { date: inDays(10) }, estimatedMin: 240 });
  await task("Viết đoạn văn 200 từ", english, { due: { date: inDays(5) }, estimatedMin: 60 });
  await task("Mua vở kẻ ngang", null, {});
  const block = (one: TaskDTO, days: number, start: string, end: string) => call(page, "POST", "/time-blocks", { taskId: one.id, start: at(days, start), end: at(days, end) });
  await block(drill, 0, "19:00", "20:30");
  await block(csv, 1, "19:30", "21:00");
  await block(review, 2, "16:00", "17:30");
  await block(review, 4, "16:00", "17:30");
  await call(page, "PUT", `/subjects/${math.id}/grades`, { mode: "parts", parts: [
    { name: "Điểm trong lớp", weight: 10, score: 9 }, { name: "Giữa kỳ", weight: 40, score: 7 }, { name: "Cuối kỳ", weight: 50, score: null }] }, math.version);
  await call(page, "POST", "/goals", { title: "Xong hết bài tập Toán", period: "month", dueOn: inDays(20), subjectIds: [math.id] });
  await call(page, "POST", "/goals", { title: "Nộp đồ án Python", period: "week", dueOn: inDays(6), taskIds: [csv.id] });
  for (const [days, minutes, one] of [[-1, 75, math], [-2, 50, code], [-3, 90, english], [-4, 40, math], [-5, 60, code]] as const)
    await call(page, "POST", "/focus/manual", { date: inDays(days), time: "19:30", minutes, subjectId: one.id });
  for (const text of ["Ý tưởng đồ án\nỨng dụng xếp lịch học cho sinh viên", "Mật độ học mỗi tuần\n12 giờ, nghỉ Chủ nhật", "Ôn thi giữa kỳ\nPhạm vi: chương 1 đến chương 3.\nĐược mang một tờ A4 viết tay."])
    await call(page, "POST", "/notes", { body: bodyOf(text) });
  await call(page, "PUT", "/guides/lam-quen/progress", { version: 1, step: 0, status: "skipped" });
  await call(page, "POST", "/notifications/read", {});
  return { math: math.id, csv: csv.id, physics: physics.id };
}

test("takes the pictures", async ({ page, browser, baseURL }) => {
  test.setTimeout(900_000);
  const { a, id: hub, sprints } = await term(browser, baseURL!);
  await page.context().addCookies(await a.context.cookies());
  await open(page, "/today");
  const { math, csv, physics } = await seed(page);
  await call(page, "POST", `/hubs/${hub}/votes`, { action: "delete_hub" });
  await call(page, "POST", `/hubs/${hub}/events`, { title: "Chốt phần mạch", start: { date: inDays(1), time: "20:00" }, end: { date: inDays(1), time: "21:00" }, link: "https://meet.example.test/abc" }).catch(() => {});

  const press = (name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).locator("visible=true").first().click();
  const preview = async (name: string) => { await press(name); await expect(page.getByRole("dialog").getByRole("button", { name: /^Áp dụng/ })).toBeVisible(); };
  /** Balances next week, once, so that the history has something in it. After the picture of the balancing itself. */
  const balanced = async () => {
    if ((await call<unknown[]>(page, "GET", "/schedule-plans")).length) return;
    await open(page, `/week?day=${inDays(7)}`);
    await preview("Cân bằng tuần");
    await page.getByRole("dialog").getByRole("button", { name: /^Áp dụng/ }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await open(page, "/calendar");
  };
  /** A plan for one subject, once, with three sessions that ended today. */
  let planned: string | undefined;
  const learning = async () => {
    if (planned) return planned;
    const topics = await call<{ id: string; parentId: string | null }[]>(page, "GET", `/topics?subjectId=${physics}`);
    const draft = { subjectId: physics, examId: null, title: "Học Vật lý đại cương", startDate: inDays(1), endDate: inDays(21), lessonIds: topics.filter(({ parentId }) => parentId).map(({ id }) => id), minutes: [], settings: { ...START_SETTINGS, ...TEMPLATES[3]!.method } };
    const { now, hash } = await call<PreviewDTO>(page, "POST", "/study-plans/preview", draft);
    planned = (await call<{ id: string }>(page, "POST", "/study-plans", { ...draft, now, hash })).id;
    const { sessions } = await call<StudyPlanDTO>(page, "GET", `/study-plans/${planned}`);
    for (const [i, one] of sessions.slice(0, 5).reverse().entries()) {
      const until = new Date(Date.now() - (5 + i * 70) * 60_000), length = Date.parse(one.endAt) - Date.parse(one.startAt);
      await admin`update app.time_blocks set start_at = ${new Date(until.getTime() - length)}, end_at = ${until} where id = ${one.id}`;
      if (i > 2) await call(page, "POST", `/time-blocks/${one.id}/outcome`, i === 3 ? { outcome: "partial", missingMin: 25 } : { outcome: "done" }, one.version);
    }
    return planned;
  };
  const next = (name: string) => page.locator("main").getByRole("button", { name, exact: true }).click();
  const chosen = () => expect(page.getByText(/^Đã chọn [1-9]/)).toBeVisible();
  const shots: Record<string, [path: string, then?: () => Promise<unknown>]> = {
    "di-chuyen": ["/today", async () => { await press("Tìm nhanh"); await page.keyboard.type("toan"); await page.waitForTimeout(600); }],
    "them-nhanh": ["/today", () => press("Thêm nhanh")],
    "lich": ["/calendar?view=week"],
    "thoi-khoa-bieu": ["/calendar", async () => { await press("Thêm"); await page.getByRole("menuitem", { name: "Lịch học mỗi tuần" }).click(); }],
    "ghi-chu": ["/notes", () => page.getByRole("region", { name: "Danh sách ghi chú" }).getByRole("button", { name: /^Ôn thi/ }).click()],
    "diem": [`/subjects/${math}?tab=grades`],
    "moi-ban": [`/hubs/${hub}`, () => press("Mời")],
    "tai-lieu-nhom": [`/hubs/${hub}`, async () => {
      const docs = page.locator("[data-guide-id=hub-docs]");
      if (!(await call<{ links: unknown[] }>(page, "GET", `/hubs/${hub}/docs`)).links.length) {
        const { version } = await call<{ version: number }>(page, "GET", `/hubs/${hub}`);
        await call(page, "PATCH", `/hubs/${hub}`, { description: "Đồ án đo nhiệt độ phòng học bằng cảm biến, gửi dữ liệu qua MQTT.\nMã nguồn: https://github.com/nhom-iot/do-an" }, version);
        await call(page, "POST", `/hubs/${hub}/links`, { url: "https://github.com/nhom-iot/do-an", title: "Repo GitHub" });
        await call(page, "POST", `/hubs/${hub}/links`, { url: "https://drive.google.com/drive/folders/1", title: "Thư mục Drive của nhóm" });
        await open(page, `/hubs/${hub}`);
        await docs.getByLabel("Chọn file để tải lên").setInputFiles(["Đề cương đồ án.pdf", "Báo cáo giữa kỳ.pdf"].map((name, i) => ({ name, mimeType: "", buffer: Buffer.concat([Buffer.from("%PDF-1.7"), Buffer.alloc(900_000 * (i + 1))]) })));
        await expect(docs.getByRole("link", { name: /^Tải về/ })).toHaveCount(2);
      }
      await docs.evaluate((el) => el.scrollIntoView({ block: "center" }));
    }],
    "giao-task": [`/hubs/${hub}?tab=board&sprint=${sprints.three.id}`],
    "sprint": [`/hubs/${hub}?tab=plan`],
    "lich-nhom": [`/hubs/${hub}?tab=calendar`],
    "bieu-quyet": [`/hubs/${hub}?tab=votes`],
    ...Object.fromEntries(["giao-dien", "mat-khau"].map((id) => [id, ["/settings", () => page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ block: "center" }))]])),
    "gio-ranh": ["/settings", () => page.locator("#gio-hoc").evaluate((el) => { el.scrollIntoView({ block: "start" }); })],
    "xep-tu-dong": ["/today", () => preview("Xếp lịch hôm nay")],
    "can-bang-tuan": [`/week?day=${inDays(7)}`, () => preview("Cân bằng tuần")],
    "xep-viec-gap": [`/tasks/${csv}`, () => press("Xếp giờ làm")],
    "hoan-tac-lich": ["/calendar", async () => { await balanced(); await press("Xếp tự động"); await page.getByRole("menuitem", { name: "Lịch sử xếp lịch" }).click(); await expect(page.getByRole("dialog").getByRole("listitem").first()).toBeVisible(); }],
    "ke-hoach-hoc": [`/study-plans/new?subject=${math}`, async () => { await chosen(); await next("Tiếp tục"); await next("Xem trước"); await expect(page.getByRole("heading", { name: /^\d+ phiên/ })).toBeVisible(); }],
    "mau-ke-hoach": [`/study-plans/new?subject=${math}`, chosen],
    "sau-phien-hoc": ["/today", async () => { await learning(); await open(page, "/today"); await expect(page.getByRole("button", { name: "Đã học xong" }).first()).toBeVisible(); }],
    "xep-lai-ke-hoach": ["/study-plans", async () => {
      const id = await learning(), { sessions } = await call<StudyPlanDTO>(page, "GET", `/study-plans/${id}`);
      for (const one of sessions.filter(({ state }) => state === "waiting")) await call(page, "POST", `/time-blocks/${one.id}/outcome`, { outcome: "missed" }, one.version);
      await open(page, `/study-plans/${id}`);
      await preview("Xếp lại");
    }],
    "ghi-gio": ["/focus", () => press("Ghi giờ đã học")],
  };
  mkdirSync("public/guide", { recursive: true });
  for (const { id, page: home, shot } of ARTICLES) {
    if (shot === false || (process.env.GUIDE_ONLY && !process.env.GUIDE_ONLY.split(",").includes(id))) continue;
    const [path, then] = shots[id] ?? [home];
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await open(page, path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expect(page.locator("main [role=status][aria-busy=true]")).toHaveCount(0);
      await then?.();
      await page.waitForTimeout(900);
      const file = `public/guide/${id}-${theme}.webp`;
      await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(file);
      expect(statSync(file).size, file).toBeLessThan(150_000);
    }
  }
});
