import { expect, test, type Page } from "@playwright/test";
import type { DashboardDTO } from "../../src/modules/dashboard/service";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call, everySize, looksRight } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
// Neither the time zone nor the language of the browser may show in the dates.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);

const ZONES = ["Asia/Ho_Chi_Minh", "America/New_York", "Europe/London", "Asia/Tokyo"];
const hourIn = (timeZone: string) => Number(new Intl.DateTimeFormat("en", { timeZone, hour: "2-digit", hourCycle: "h23" }).format());
/** Where it is the middle of the day now: whenever the tests run, "today" lasts longer than a test, and 23:59 is still to come. */
const ZONE = ZONES.reduce((best, zone) => (Math.abs(hourIn(zone) - 12) < Math.abs(hourIn(best) - 12) ? zone : best));
/** A place a few hours east of each: there it is still the same day, but 23:59 here is already tomorrow. */
const EAST: Record<string, string> = { "Asia/Ho_Chi_Minh": "tokyo", "America/New_York": "london", "Europe/London": "dubai", "Asia/Tokyo": "auckland" };
/** The day `n` days from now in the profile's zone, "2026-12-28". */
const day = (n: number, timeZone = ZONE) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(Date.now() + n * 86_400_000);

let userId = "";
test.beforeEach(async ({ page, context, baseURL }) => {
  ({ id: userId } = await signIn(context, baseURL!));
  await admin`update app.profiles set timezone = ${ZONE} where id = ${userId}`;
  await open(page, "/dashboard");
});

const card = (page: Page, label: string) => page.locator("main section").filter({ has: page.locator("p").getByText(label, { exact: true }) });
/** The number itself, without the label and the note. */
const value = (page: Page, label: string) => card(page, label).locator("p").nth(1);
const rate = (page: Page) => page.getByRole("group", { name: "Hoàn thành tuần" });
const deadlines = (page: Page) => page.getByRole("region", { name: "Sắp đến hạn" });
const schedule = (page: Page) => page.getByRole("region", { name: "Lịch hôm nay" });
const steps = (page: Page) => page.getByRole("region", { name: "Ba bước để bắt đầu" });
const step = (page: Page, name: string) => steps(page).getByRole("listitem").filter({ hasText: name });
const row = (page: Page, title: string) => page.locator("[data-row]").filter({ hasText: title });
const tick = (page: Page, title: string) => page.getByRole("checkbox", { name: `Xong: ${title}`, exact: true });
const make = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const finish = (page: Page, task: TaskDTO) => call<TaskDTO>(page, "POST", `/tasks/${task.id}/transition`, { to: "completed" }, task.version);
const subject = (page: Page, name = "Toán cao cấp") => call<{ id: string }>(page, "POST", "/subjects", { name, color: "courses", newSemester: { name: "Học kỳ 1" } });
const at = (date: string, time: string) => ({ date, time });
/** A class on every day of the week from today on, so that there is one today. */
const timetable = (page: Page, subjectId: string, title = "Toán cao cấp") => call(page, "POST", "/event-series", {
  title, kind: "class", subjectId,
  sessions: [{ weekday: new Date(`${day(0)}T00:00:00Z`).getUTCDay(), localStart: "07:00", localEnd: "09:00", startDate: day(0), endDate: day(60), intervalWeeks: 1, location: "A2-301" }],
});

test("the cards show the numbers of the server, and no card for what there is no data on", async ({ page }) => {
  await finish(page, await make(page, "Việc đã xong", { due: { date: day(0) } }));
  await make(page, "Việc hôm nay một", { due: { date: day(0) } });
  await make(page, "Việc hôm nay hai", { due: { date: day(0) } });
  await make(page, "Việc trễ", { due: { date: day(-30) } });
  for (let i = 1; i <= 5; i++) await make(page, `Việc ngày ${i}`, { due: { date: day(i) } });
  await page.reload();
  await expect(value(page, "Hôm nay")).toHaveText("1/3");
  await expect(value(page, "Sắp đến hạn")).toHaveText("7");
  await expect(value(page, "Quá hạn")).toHaveText("1");
  const { week } = await call<DashboardDTO>(page, "GET", "/dashboard");
  await expect(rate(page)).toContainText(`${Math.round(week.rate! * 100)}%`);
  await expect(rate(page)).toContainText(`${week.done}/${week.total} task`);
  await expect(deadlines(page).locator("[data-row]")).toHaveCount(5);
  await expect(row(page, "Việc hôm nay một")).toContainText("Hôm nay, 23:59");
  await expect(row(page, "Việc ngày 1")).toContainText("Ngày mai, 23:59");
  await expect(page.locator("main").getByText(/giờ học|hub/i)).toHaveCount(0);
});

test("with nothing due this week the rate says that there is none yet, not 0 %", async ({ page }) => {
  await expect(rate(page)).toContainText("Chưa có");
  await expect(rate(page)).not.toContainText("%");
  await expect(deadlines(page)).toContainText("Không có task nào đến hạn");
  await expect(schedule(page)).toContainText("Hôm nay không có lịch");
});

test("finishing a task and undoing it change the numbers without a reload, and the keyboard stays in the list", async ({ page }) => {
  await page.routeWebSocket(/realtime/, () => {}); // the page has to know by itself, not from the signal to other devices
  await finish(page, await make(page, "Việc đã xong", { due: { date: day(0) } }));
  await make(page, "Việc một", { due: { date: day(0), time: "23:58" } });
  await make(page, "Việc hai", { due: { date: day(0) } });
  await page.reload();
  await expect(value(page, "Hôm nay")).toHaveText("1/3");
  await page.evaluate(() => { (window as { same?: boolean }).same = true; });
  await tick(page, "Việc một").focus();
  await page.keyboard.press("Space");
  await expect(value(page, "Hôm nay")).toHaveText("2/3");
  await expect(value(page, "Sắp đến hạn")).toHaveText("1");
  await expect(row(page, "Việc một")).toHaveCount(0);
  await expect(tick(page, "Việc hai")).toBeFocused();
  await page.locator(".toast").getByRole("button", { name: "Hoàn tác" }).click();
  await expect(value(page, "Hôm nay")).toHaveText("1/3");
  await expect(row(page, "Việc một")).toBeVisible();
  await page.getByRole("button", { name: "Tùy chọn cho Việc hai" }).click();
  await page.getByRole("menuitem", { name: "Xóa task" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(value(page, "Hôm nay")).toHaveText("1/2");
  expect(await page.evaluate(() => (window as { same?: boolean }).same)).toBe(true);
});

test("a change on another device arrives without the page going back to loading", async ({ page }) => {
  await make(page, "Việc một", { due: { date: day(0) } });
  await page.reload();
  await expect(value(page, "Hôm nay")).toHaveText("0/1");
  await page.evaluate(() => {
    const seen = window as { loading?: number };
    seen.loading = 0;
    new MutationObserver(() => { if (document.querySelector("main [aria-busy=true]")) seen.loading!++; }).observe(document.querySelector("main")!, { childList: true, subtree: true });
  });
  await make(page, "Việc hai", { due: { date: day(0) } });
  await expect(value(page, "Hôm nay")).toHaveText("0/2");
  await expect(row(page, "Việc hai")).toBeVisible();
  expect(await page.evaluate(() => (window as { loading?: number }).loading)).toBe(0);
});

test("the week in hours, the next exam and the tasks of each subject", async ({ page }) => {
  const { id } = await subject(page);
  await timetable(page, id);
  const task = await make(page, "Làm bài tập", { subjectId: id });
  await finish(page, await make(page, "Đọc chương 1", { subjectId: id }));
  await call(page, "POST", "/time-blocks", { taskId: task.id, start: at(day(0), "20:00"), end: at(day(0), "21:30") });
  await call(page, "POST", "/exams", { subjectId: id, title: "Giữa kỳ", start: at(day(5), "08:00"), durationMin: 90 });
  await page.reload();
  const hours = page.getByRole("region", { name: "Giờ đã xếp tuần này" });
  await expect(hours.getByRole("img")).toHaveCount(7);
  await expect(hours.getByRole("img", { name: /phiên làm việc 1 giờ 30, buổi học 2 giờ/ })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Kỳ thi sắp tới" }).getByRole("listitem")).toContainText(["Còn 5 ngày"]);
  await expect(page.getByRole("region", { name: "Task theo môn" })).toContainText("1/2 xong");
});

test("today's schedule is in the time of the profile, and leads to the subject or the task", async ({ page }) => {
  const { id } = await subject(page);
  await timetable(page, id);
  const task = await make(page, "Làm bài tập", { due: { date: day(-1) } });
  await call(page, "POST", "/time-blocks", { taskId: task.id, start: at(day(0), "20:00"), end: at(day(0), "21:30") });
  await call(page, "POST", "/events", { title: "Đi tàu đêm", kind: "other", start: at(day(-1), "22:00"), end: at(day(0), "05:00") });
  await call(page, "POST", "/events", { title: "Ngày mai", kind: "other", start: at(day(1), "08:00"), end: at(day(1), "09:00") });
  await page.reload();
  const items = schedule(page).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText("22:00–05:00");
  await expect(items.nth(0)).toContainText("từ hôm qua");
  await expect(items.nth(1)).toContainText("07:00–09:00");
  await expect(items.nth(1)).toContainText("A2-301");
  await expect(items.nth(2)).toContainText("20:00–21:30");
  await expect(items.nth(2)).toContainText("Sau hạn của task");
  await expect(items.nth(1).getByRole("link", { name: /Toán cao cấp/ })).toHaveAttribute("href", `/subjects/${id}`);
  await items.nth(2).getByRole("link", { name: /Làm bài tập/ }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
});

test("a new time zone in Settings changes what today is", async ({ page }) => {
  await make(page, "Việc cuối ngày", { due: { date: day(0) } }); // 23:59
  await page.reload();
  await expect(value(page, "Hôm nay")).toHaveText("0/1");
  await expect(row(page, "Việc cuối ngày")).toContainText("Hôm nay, 23:59");
  await page.getByRole("button", { name: /^Tài khoản của/ }).click();
  await page.getByRole("menuitem", { name: "Cài đặt" }).click();
  const profile = page.getByRole("form", { name: "Hồ sơ" });
  await profile.getByRole("combobox", { name: "Múi giờ" }).click();
  await page.keyboard.type(EAST[ZONE]!);
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await profile.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(profile.getByRole("status")).toHaveText("Đã lưu.");
  await page.getByRole("link", { name: "Tổng quan" }).first().click();
  await expect(value(page, "Hôm nay")).toHaveText("0");
  await expect(row(page, "Việc cuối ngày")).toContainText("Ngày mai, 0");
});

test("a new account has three steps, which go away once each is done", async ({ page }) => {
  await expect(steps(page).getByRole("listitem")).toHaveCount(3);
  await expect(step(page, "Thêm môn học").getByRole("link", { name: "Thêm môn" })).toHaveAttribute("href", "/subjects");
  await expect(step(page, "Nhập thời khóa biểu")).toContainText("Cần có môn học trước");
  await expect(step(page, "Nhập thời khóa biểu").getByRole("link")).toHaveCount(0);

  await step(page, "Thêm việc đầu tiên").getByRole("button", { name: "Thêm task" }).focus();
  await page.keyboard.press("Enter");
  // The answer comes after the form has given the focus back to its button, which then goes away.
  await page.route("**/api/v1/tasks?limit=1", async (route) => { await new Promise((done) => setTimeout(done, 800)); await route.continue(); });
  await page.getByLabel("Tên task").fill("Mua vở");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(step(page, "Thêm việc đầu tiên")).toContainText("Đã xong");
  expect(await page.evaluate(() => document.querySelector("main")!.contains(document.activeElement))).toBe(true);

  const { id } = await subject(page);
  await expect(step(page, "Thêm môn học")).toContainText("Đã xong");
  await expect(step(page, "Nhập thời khóa biểu").getByRole("link", { name: "Nhập lịch" })).toHaveAttribute("href", `/subjects/${id}`);
  await timetable(page, id);
  await expect(steps(page)).toHaveCount(0);
  await page.reload();
  await expect(card(page, "Hôm nay")).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
});

test("loading, an error with a way to try again, and old numbers that say so", async ({ page }) => {
  await make(page, "Việc một", { due: { date: day(0) } });
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  const url = "**/api/v1/dashboard", broken = { status: 500, json: { error: { code: "INTERNAL", message: "Có lỗi ở máy chủ." } } };
  await page.route(url, async (route) => { await held; await route.fulfill(broken); });
  await open(page, "/dashboard");
  await expect(page.getByRole("status", { name: "Đang tải tổng quan" })).toBeVisible();
  release();
  await expect(page.getByText("Chưa tải được tổng quan")).toBeVisible({ timeout: 20_000 });
  await page.unroute(url);
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(value(page, "Hôm nay")).toHaveText("0/1");
  await page.route(url, (route) => route.fulfill(broken));
  await make(page, "Việc hai", { due: { date: day(0) } });
  await expect(page.getByRole("alert").filter({ hasText: "Số liệu có thể đã cũ" })).toBeVisible({ timeout: 20_000 });
  await expect(value(page, "Hôm nay")).toHaveText("0/1");
});

// Safari and Firefox get frosted glass, which this name in the browser gives too.
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
for (const glass of ["bent", "frosted"] as const) test.describe(`${glass} glass`, () => {
  if (glass === "frosted") test.use({ userAgent: FIREFOX });
  for (const colorScheme of ["light", "dark"] as const) {
    test(`the dashboard is readable at every size, new and in use, ${colorScheme}`, async ({ page }) => {
      test.setTimeout(300_000);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      const sizes = async (ready: () => Promise<unknown>) => {
        await everySize(page, "/dashboard", ready);
        await page.setViewportSize({ width: 1024, height: 768 });
        await open(page, "/dashboard");
        await ready();
        await looksRight(page, "/dashboard 1024 px");
      };
      await sizes(() => expect(steps(page)).toBeVisible());
      const { id } = await subject(page);
      await timetable(page, id);
      await make(page, "Nộp báo cáo thí nghiệm có một cái tên khá dài để xem nó xuống dòng ra sao", { subjectId: id, priority: "high", due: { date: day(1) } });
      await make(page, "Việc trễ", { due: { date: day(-1) } });
      const task = await make(page, "Làm bài tập", { subjectId: id, due: { date: day(0) } });
      await call(page, "POST", "/time-blocks", { taskId: task.id, start: at(day(0), "08:00"), end: at(day(0), "08:30") });
      await sizes(() => expect(schedule(page).getByText("Trùng lịch")).toBeVisible());
    });
  }
});

test("a session that ended is asked about once, not every minute", async ({ page, context }) => {
  await page.clock.install();
  await open(page, "/dashboard");
  await expect(page.getByRole("heading", { name: "Lịch hôm nay" })).toBeVisible();
  await context.clearCookies();
  await page.clock.runFor(61_000);
  const ask = page.getByRole("dialog", { name: "Đăng nhập lại" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Để sau" }).click();
  await expect(page.getByText("Số liệu có thể đã cũ.")).toBeVisible();
  await page.clock.runFor(130_000);
  await page.waitForTimeout(500);
  await expect(ask).toHaveCount(0);
});
