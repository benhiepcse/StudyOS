import { expect, test, type Page } from "@playwright/test";
import type { EventDTO } from "../../src/modules/calendar/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// The forms for events and sessions, as the calendar opens them. Runs on the production build with the real API.
const DAY = "/calendar?view=day&day=2035-01-08";
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, DAY);
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const form = (page: Page, name = "Thêm sự kiện") => page.getByRole("dialog", { name, exact: true });
const box = (page: Page, name: string) => page.getByRole("dialog").getByRole("textbox", { name, exact: true });
const toast = (page: Page) => page.locator(".toast");
const at = (start: string, end: string, date = "2035-01-08") => ({ start: { date, time: start }, end: { date, time: end } });
const make = (page: Page, more = {}) => call<EventDTO>(page, "POST", "/events", { title: "Họp nhóm", kind: "meeting", ...at("09:00", "10:00"), ...more });
const get = (page: Page, id: string) => call<EventDTO>(page, "GET", `/events/${id}`);
const item = (page: Page, id: string) => page.locator(`[data-item^="event:${id}"]`);
/** A press in the empty hours of the day, at 14:00. */
async function add(page: Page) {
  const row = page.locator('[data-time="14:00:00"]').last();
  await row.scrollIntoViewIfNeeded();
  const line = (await row.boundingBox())!, day = (await page.locator('[role=cell][data-date="2035-01-08"]').last().boundingBox())!;
  await page.mouse.click(day.x + day.width - 12, line.y + 6);
  await expect(form(page)).toBeVisible();
}
async function edit(page: Page, id: string) {
  await open(page, DAY);
  await item(page, id).click();
  await expect(box(page, "Tên sự kiện")).toHaveValue(/./);
}

test("a new event starts at the time that was picked; an exam locks itself, and says so", async ({ page }) => {
  const sent = writes(page);
  await add(page);
  await expect(box(page, "Tên sự kiện")).toBeFocused();
  await expect(box(page, "Ngày")).toHaveValue("08/01/2035");
  await expect(box(page, "Bắt đầu")).toHaveValue("14:00");
  await page.keyboard.press("Enter");
  await expect(box(page, "Tên sự kiện")).toHaveAccessibleDescription("Nhập tên sự kiện.");
  await page.keyboard.type("Thi giữa kỳ");
  const lock = page.getByRole("switch", { name: "Khóa giờ" });
  await expect(lock).not.toBeChecked();
  await page.getByRole("radio", { name: "Thi", exact: true }).click();
  await expect(lock).toHaveCount(0);
  await expect(form(page)).toContainText("Giờ thi luôn khóa trên lịch, chỉ đổi được ở trang Lịch thi.");
  await box(page, "Bắt đầu").fill("16:00");
  await button(page, "Lưu sự kiện").click();
  await expect(box(page, "Kết thúc")).toBeFocused();
  await expect(box(page, "Kết thúc")).toHaveAccessibleDescription("Phải sau giờ bắt đầu. Nếu sang ngày khác, chọn thêm ngày kết thúc.");
  await box(page, "Kết thúc").fill("17:30");
  await button(page, "Lưu sự kiện").click();
  await expect(toast(page)).toContainText("Đã thêm “Thi giữa kỳ”");
  await expect(form(page)).toHaveCount(0);
  await expect(page.locator("[data-item]")).toContainText("Lịch thi: Thi giữa kỳ, 16:00–17:30, Đã khóa");
  expect(sent.map(({ body }) => body)).toEqual([{ title: "Thi giữa kỳ", kind: "exam", subjectId: null, locked: true, location: "", notes: "", ...at("16:00", "17:30") }]);
});

test("an event that clashes is saved, and the form says with what and when", async ({ page }) => {
  await make(page, at("15:00", "16:00"));
  await add(page);
  await box(page, "Tên sự kiện").fill("Học bù");
  await box(page, "Bắt đầu").fill("15:15");
  await box(page, "Kết thúc").fill("16:15");
  await button(page, "Lưu sự kiện").click();
  const done = form(page, "Đã lưu, nhưng trùng giờ");
  await expect(done.getByRole("listitem")).toHaveText("Sự kiện “Họp nhóm”T2, 08/01/2035, 15:00–16:00");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await call<EventDTO[]>(page, "GET", "/events?from=2035-01-08&to=2035-01-08")).toHaveLength(2);
});

test("a locked event holds its time until the lock is off; then one save moves it, also after a lost answer", async ({ page }) => {
  const { id } = await make(page, { locked: true, title: "Họp cuối kỳ" });
  await edit(page, id);
  await expect(box(page, "Tên sự kiện")).toBeFocused();
  await expect(box(page, "Bắt đầu")).toBeDisabled();
  await page.getByRole("switch", { name: "Khóa giờ" }).click();
  await box(page, "Ngày").fill("09/01/2035");
  const sent = writes(page);
  // The lock goes, but the answer about the new time gets lost.
  let lost = false;
  await page.route(`**/api/v1/events/${id}`, async (route) => {
    if (lost || route.request().method() !== "PATCH" || !route.request().postDataJSON().start) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await button(page, "Lưu thay đổi").click();
  await expect(form(page, "Sửa sự kiện")).toHaveCount(0);
  expect(sent.map(({ body }) => body).slice(0, 2)).toEqual([{ locked: false }, { locked: false, ...at("09:00", "10:00", "2035-01-09") }]);
  expect(sent.slice(2)).toEqual(sent.slice(0, 2));
  expect(await get(page, id)).toMatchObject({ locked: false, startAt: "2035-01-09T02:00:00.000Z", version: 3 });
});

test("an event changed elsewhere: typing stays through a change and through the conflict", async ({ page }) => {
  const { id } = await make(page);
  await edit(page, id);
  await box(page, "Tên sự kiện").fill("Họp của tôi");
  const again = page.waitForResponse((r) => r.url().endsWith(`/events/${id}`) && r.request().method() === "GET");
  await call(page, "PATCH", `/events/${id}`, { title: "Họp ở máy khác", location: "B1" }, 1);
  await again;
  await expect(box(page, "Tên sự kiện")).toHaveValue("Họp của tôi");
  await expect(box(page, "Địa điểm")).toHaveValue("");
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("alert").filter({ hasText: "Dữ liệu đã đổi ở nơi khác" })).toBeVisible();
  await expect(box(page, "Tên sự kiện")).toHaveValue("Họp của tôi");
  await expect(box(page, "Địa điểm")).toHaveValue("B1");
  await button(page, "Lưu thay đổi").click();
  await expect(form(page, "Sửa sự kiện")).toHaveCount(0);
  expect(await get(page, id)).toMatchObject({ title: "Họp của tôi", location: "B1", version: 3 });
});

test("an event is deleted from its form; one that cannot be loaded says so", async ({ page }) => {
  const { id } = await make(page);
  await edit(page, id);
  await button(page, "Xóa sự kiện").click();
  await page.getByRole("dialog", { name: "Xóa sự kiện này?" }).getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toast(page)).toContainText("Đã xóa “Họp nhóm”");
  await expect(item(page, id)).toHaveCount(0);

  const other = await make(page);
  await open(page, DAY);
  await expect(item(page, other.id)).toBeVisible();
  await page.route(`**/api/v1/events/${other.id}`, (route) => route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "x" } } }));
  await item(page, other.id).click();
  await expect(form(page, "Sửa sự kiện")).toContainText("Chưa tải được sự kiện", { timeout: 20_000 });
  await expect(form(page, "Sửa sự kiện").getByRole("button", { name: "Thử lại" })).toBeVisible();
  await expect(button(page, "Lưu thay đổi")).toBeDisabled();
});

test("a session picked in a calendar: the scope is asked first, then the form for it opens", async ({ page }) => {
  const { series: [series] } = await call<{ series: { id: string }[] }>(page, "POST", "/event-series", { title: "Toán", kind: "class",
    sessions: [{ weekday: 1, localStart: "07:30", localEnd: "09:30", startDate: "2035-01-01", endDate: "2035-01-31", intervalWeeks: 1 }] });
  const session = page.locator(`[data-item="series:${series!.id}:2035-01-08"]`);
  await open(page, DAY);
  await session.click();
  await expect(page.getByRole("dialog", { name: "Sửa buổi nào?" })).toContainText("Toán, T2, 08/01/2035, 07:30–09:30");
  await expect(page.getByRole("radio", { name: "Chỉ buổi này" })).toBeChecked();
  await button(page, "Tiếp tục").click();
  await expect(box(page, "Ngày")).toBeFocused();
  await box(page, "Địa điểm").fill("B1");
  await button(page, "Lưu thay đổi").click();
  await expect(toast(page)).toContainText("Đã lưu buổi T2, 08/01/2035");
  await expect(session).toContainText("B1");
  await expect(session).toBeFocused();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the event form is readable, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { id } = await make(page, { locked: true, title: "Họp cuối kỳ" });
    for (const size of [360, 768, 1440]) {
      await page.setViewportSize({ width: size, height: 1300 });
      await open(page, DAY);
      await add(page);
      await button(page, "Lưu sự kiện").click();
      await looksRight(page, `new ${size} px`, "[role=dialog]");
      await edit(page, id);
      await looksRight(page, `locked ${size} px`, "[role=dialog]");
    }
  });
}
