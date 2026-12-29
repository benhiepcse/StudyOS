import { expect, test, type Page } from "@playwright/test";
import { weekDates } from "../../src/modules/calendar/plan";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call, everySize, looksRight } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
const ZONE = "Asia/Ho_Chi_Minh"; // of a new profile
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
let me = "";
test.beforeEach(async ({ page, context, baseURL }) => {
  me = (await signIn(context, baseURL!)).id;
  await open(page, "/insights");
});

const day = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() + n * 86_400_000);
const shown = (iso: string) => iso.split("-").reverse().join("/");
/** The week before this one: nothing in it depends on what time it is now. */
const LAST = weekDates(day(-7), 1);
const part = (page: Page, name: string) => page.getByRole("region", { name });
const bars = (page: Page) => part(page, "Giờ học thật").getByRole("img");
const studied = (page: Page, date: string, time: string, minutes: number, more = {}) => call(page, "POST", "/focus/manual", { date, time, minutes, ...more });
async function due(page: Page, date: string, doneAt?: string) {
  const task = await call<TaskDTO>(page, "POST", "/tasks", { title: `Việc ${date}`, due: { date, time: "12:00" } });
  if (!doneAt) return;
  await call(page, "POST", `/tasks/${task.id}/transition`, { to: "completed" }, task.version);
  await admin`update app.tasks set completed_at = ${doneAt} where id = ${task.id}`;
}
/** Last week: 2 hours 30 in two subjects, one session over midnight, planned hours, and 4 tasks of which 2 were on time. */
async function fill(page: Page) {
  const math = await call<{ id: string; semesterId: string }>(page, "POST", "/subjects", { name: "Giải tích 2", color: "courses", newSemester: { name: "Học kỳ 1" } });
  await studied(page, LAST[1]!, "23:30", 60, { subjectId: math.id });
  await studied(page, LAST[3]!, "08:00", 90);
  await studied(page, weekDates(day(-14), 1)[0]!, "08:00", 70);
  const task = await call<TaskDTO>(page, "POST", "/tasks", { title: "Làm bài" });
  await call(page, "POST", "/time-blocks", { taskId: task.id, start: { date: LAST[1], time: "19:00" }, end: { date: LAST[1], time: "21:00" } });
  await due(page, LAST[0]!, `${LAST[0]}T01:00:00Z`);
  await due(page, LAST[2]!, `${LAST[2]}T04:00:00Z`);
  await due(page, LAST[2]!, `${LAST[4]}T04:00:00Z`);
  await due(page, LAST[5]!);
}

test("a new account: nothing is a zero per cent, and every part says what is missing", async ({ page }) => {
  await expect(part(page, "Giờ học thật")).toContainText("Chưa có giờ nào");
  await expect(part(page, "Task đến hạn")).toContainText("Chưa có task đến hạn trong tuần này.");
  await expect(part(page, "Đang tồn đọng")).toContainText("Không có việc nào quá hạn.");
  await expect(page.getByRole("main")).not.toContainText("%");
  await expect(page.getByRole("button", { name: "Tuần sau" })).toBeDisabled();
});

test("last week: hours by day and subject, compared with the week before; 2 of 4 on time is 50%", async ({ page }) => {
  await fill(page);
  await page.reload();
  await page.getByRole("button", { name: "Tuần trước" }).click();
  const hours = part(page, "Giờ học thật");
  await expect(hours).toContainText("2 giờ 30");
  await expect(page).toHaveURL(`/insights?date=${LAST[0]}`);
  await expect(hours).toContainText("Nhiều hơn tuần trước 1 giờ 20");
  await expect(bars(page)).toHaveCount(7);
  await expect(bars(page).nth(1)).toHaveAccessibleName(`Thứ Ba ${shown(LAST[1]!).slice(0, 5)}: đã học 30 phút, đã xếp 2 giờ`);
  await expect(bars(page).nth(2)).toHaveAccessibleName(/đã học 30 phút, đã xếp 0 phút$/);
  await expect(hours.getByRole("table", { name: "Giờ theo ngày" }).getByRole("row").nth(4)).toContainText("1 giờ 30");
  await bars(page).nth(1).focus();
  await expect(page.locator("[role=tooltip]")).toContainText("đã học 30 phút"); // for the keyboard, not only the mouse
  await page.keyboard.press("Tab");
  await expect(bars(page).nth(2)).toBeFocused();
  // The bars are at most 24 px wide, 2 px apart, on one axis.
  const [one, two] = await Promise.all([0, 1].map(async (i) => (await bars(page).nth(1).locator("[data-bar]").nth(i).boundingBox())!));
  expect(one!.width).toBeLessThanOrEqual(24);
  expect(Math.round(two!.x - one!.x - one!.width)).toBe(2);
  expect(two!.height / one!.height).toBeCloseTo(4, 1);

  await expect(part(page, "Theo môn").getByRole("progressbar")).toHaveCount(2);
  await expect(part(page, "Theo môn")).toContainText("1 giờ · 40%");
  await expect(part(page, "Task đến hạn")).toContainText("3/4 · 75%");
  await expect(part(page, "Task đến hạn")).toContainText("2/4 · 50%");
  await expect(part(page, "Tồn đọng lúc hết tuần")).toContainText("Trễ dưới 3 ngày1 việc");

  await page.reload(); // the address has the week
  await expect(hours).toContainText("2 giờ 30");
  await page.getByRole("button", { name: "Tuần này" }).click();
  await expect(page).toHaveURL("/insights");
  await expect(part(page, "Đang tồn đọng").getByRole("link", { name: "Mở Task" })).toBeVisible();
});

test("by day, with the keyboard", async ({ page }) => {
  await studied(page, day(-1), "08:00", 45);
  await page.getByRole("radio", { name: "Tuần" }).focus();
  await page.keyboard.down("ArrowRight"); // Radix chooses while the key is down
  await expect(page).toHaveURL("/insights?period=day");
  await page.keyboard.up("ArrowRight");
  await expect(page.getByText("Hôm nay", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Ngày trước" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toContainText("Hôm qua");
  await expect(part(page, "Giờ học thật")).toContainText("45 phút");
  await expect(part(page, "Giờ học thật")).toContainText("Nhiều hơn hôm trước 45 phút");
  await expect(bars(page)).toHaveCount(0);
});

test("when the numbers cannot be loaded it says why and can try again", async ({ page }) => {
  await page.route("**/api/v1/insights*", (route) => route.fulfill({ status: 500, json: { error: { code: "INTERNAL" } } }));
  await page.reload();
  await expect(page.getByText("Chưa tải được thống kê")).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/v1/insights*");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(part(page, "Giờ học thật")).toBeVisible();
});

test("Tổng quan and the week page show what was really studied, and lead here", async ({ page }) => {
  await studied(page, LAST[3]!, "08:00", 90);
  // Just now, so that it is this week on any day.
  await admin`with s as (insert into app.focus_sessions (user_id, mode, state, source) values (${me}, 'stopwatch', 'done', 'manual') returning id)
    insert into app.focus_segments (session_id, user_id, kind, start_at, end_at) select id, ${me}, 'focus', now() - interval '2 minutes', now() - interval '1 second' from s`;
  await open(page, "/dashboard");
  await expect(page.getByRole("region", { name: "Giờ tuần này" }).getByRole("link", { name: "Thống kê" })).toHaveAttribute("href", "/insights");
  await expect(page.getByRole("region", { name: "Giờ tuần này" }).getByRole("img", { name: /đã học thật 1 phút/ })).toHaveCount(1);
  await open(page, `/week?day=${LAST[0]}`);
  await expect(page.getByRole("main")).toContainText("Đã học 1 giờ 30");
  await page.getByRole("main").getByRole("link", { name: "Thống kê" }).click();
  await expect(page).toHaveURL(`/insights?date=${LAST[0]}`);
  await expect(part(page, "Giờ học thật")).toContainText("1 giờ 30");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`every size is readable, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await fill(page);
    await everySize(page, `/insights?date=${LAST[0]}`, () => expect(bars(page)).toHaveCount(7));
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: `docs/screenshots/insights/week-${width}-${colorScheme}.png`, fullPage: width === 390 });
    }
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, `/insights?period=day&date=${LAST[1]}`);
    await expect(part(page, "Theo môn")).toBeVisible();
    await looksRight(page, "one day, 360 px");
  });
}
