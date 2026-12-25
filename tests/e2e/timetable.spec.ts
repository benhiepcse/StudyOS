import { expect, test, type Locator, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import type { Series } from "../../src/modules/calendar/series";
import type { SeriesDetail } from "../../src/modules/calendar/eventForm";
import { call, everySize, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
// Neither the time zone nor the language of the browser may show in the dates.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);

let id = "";
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/today");
  ({ id } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } }));
});

const button = (page: Page | Locator, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const toast = (page: Page) => page.locator(".toast");
const card = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Thời khóa biểu" }) });
const row = (page: Page, date: string) => page.locator(`[data-session="${date}"]`);
async function choose(page: Page, scope: Page | Locator, field: string, option: string) {
  await scope.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}
// Far ahead, so that no session is in the past. 01/01/2035 is a Monday, and so are 08/01, 15/01, 22/01 and 29/01.
const TERM = { startDate: "2035-01-01", endDate: "2035-01-31", intervalWeeks: 1 };
const MONDAY = { ...TERM, weekday: 1, localStart: "07:30", localEnd: "09:30", location: "A2-301" };
const seed = async (page: Page, sessions: object[] = [MONDAY], more = {}) =>
  (await call<{ series: Series[] }>(page, "POST", "/event-series", { title: "Toán cao cấp", kind: "class", subjectId: id, sessions, ...more })).series;
const get = (page: Page, series: string) => call<SeriesDetail>(page, "GET", `/event-series/${series}`);
const list = (page: Page) => call<Series[]>(page, "GET", "/event-series");
async function sessions(page: Page) {
  await open(page, `/subjects/${id}`);
  await button(page, "Tùy chọn cho Thứ Hai, 07:30–09:30").click();
  await page.getByRole("menuitem", { name: "Xem các buổi" }).click();
  await expect(row(page, "2035-01-08")).toBeVisible();
}
async function pick(page: Page, date: string, scope: string, action = "Sửa buổi") {
  await row(page, date).getByRole("button", { name: action }).click();
  await page.getByRole("radio", { name: scope }).click();
  await button(page, action === "Sửa buổi" ? "Tiếp tục" : "Xóa").click();
}

test("two sessions a week with common dates go out in one save, and are there after a reload", async ({ page }) => {
  await open(page, `/subjects/${id}`);
  await expect(card(page)).toContainText("Chưa có buổi học nào.");
  const sent = writes(page), form = dialog(page, "Thêm thời khóa biểu");
  await button(page, "Thêm buổi học").click();
  await expect(form.getByLabel("Tên hiện trên lịch")).toHaveValue("Toán cao cấp");
  await button(form, "Lưu thời khóa biểu").click();
  await expect(form.getByLabel("Từ ngày", { exact: true })).toBeFocused();
  await expect(form.getByLabel("Từ ngày", { exact: true })).toHaveAccessibleDescription("Chọn ngày bắt đầu.");
  await expect(form.getByRole("combobox", { name: "Thứ" })).toHaveAccessibleDescription("Chọn thứ trong tuần.");
  expect(sent).toEqual([]);

  await form.getByLabel("Từ ngày", { exact: true }).fill("01/01/2035");
  await form.getByLabel("Đến ngày", { exact: true }).fill("31/01/2035");
  const first = form.getByRole("group", { name: "Buổi 1" }), second = form.getByRole("group", { name: "Buổi 2" });
  await choose(page, first, "Thứ", "Thứ Hai");
  await first.getByRole("textbox", { name: "Bắt đầu", exact: true }).fill("0730");
  await first.getByRole("textbox", { name: "Kết thúc", exact: true }).fill("9h30");
  await first.getByLabel("Địa điểm").fill("A2-301");
  await expect(first).toContainText("5 buổi, buổi đầu T2, 01/01/2035.");
  await button(form, "Thêm buổi").click();
  await expect(second.getByRole("combobox", { name: "Thứ" })).toBeFocused();
  await expect(second.getByRole("textbox", { name: "Bắt đầu", exact: true })).toHaveValue("07:30");
  await choose(page, second, "Thứ", "Thứ Năm");
  await choose(page, second, "Lặp lại", "2 tuần một lần");
  // Its own first day, for the other week; then the common dates again, then once more its own.
  await button(second, "Đặt ngày riêng").click();
  await second.getByRole("textbox", { name: "Từ ngày" }).fill("08/01/2035");
  await expect(second).toContainText("2 buổi, buổi đầu T5, 11/01/2035.");
  await button(form, "Chép vào mọi buổi").click();
  await expect(second).toContainText("buổi đầu T5, 04/01/2035.");
  await second.getByRole("textbox", { name: "Từ ngày" }).fill("08/01/2035");
  await button(form, "Lưu thời khóa biểu").click();
  await expect(form).toHaveCount(0);
  await expect(toast(page)).toContainText("Đã thêm 2 buổi mỗi tuần của “Toán cao cấp”");
  expect(sent).toMatchObject([{ method: "POST", path: "/event-series", body: {
    title: "Toán cao cấp", kind: "class", subjectId: id,
    sessions: [MONDAY, { ...MONDAY, weekday: 4, intervalWeeks: 2, startDate: "2035-01-08" }],
  } }]);
  await page.reload();
  await expect(card(page).getByRole("listitem")).toHaveText([/Thứ Hai, 07:30–09:30A2-301 · Mỗi tuần01\/01\/2035 – 31\/01\/2035/, /Thứ Năm, 07:30–09:30A2-301 · 2 tuần một lần08\/01\/2035/]);
});

test("two presses on a slow network, and a lost answer, make one timetable; an error of the server stands at its session", async ({ page }) => {
  await open(page, `/subjects/${id}`);
  const sent = writes(page), form = dialog(page, "Thêm thời khóa biểu");
  await button(page, "Thêm buổi học").click();
  await form.getByLabel("Từ ngày", { exact: true }).fill("01/01/2035");
  await form.getByLabel("Đến ngày", { exact: true }).fill("31/01/2035");
  await choose(page, form, "Thứ", "Thứ Hai");
  await form.getByRole("textbox", { name: "Bắt đầu", exact: true }).fill("06:00");
  await form.getByRole("textbox", { name: "Kết thúc", exact: true }).fill("20:00");
  await button(form, "Lưu thời khóa biểu").click();
  await expect(form.getByRole("textbox", { name: "Kết thúc", exact: true })).toHaveAccessibleDescription("Mỗi buổi dài tối đa 12 giờ.");
  await expect(form.getByRole("textbox", { name: "Kết thúc", exact: true })).toBeFocused();
  await form.getByRole("textbox", { name: "Kết thúc", exact: true }).fill("08:00");
  await page.route("**/api/v1/event-series", async (route) => { await route.fetch(); await new Promise((done) => setTimeout(done, 400)); await route.abort(); }, { times: 1 });
  sent.length = 0;
  await form.getByLabel("Địa điểm").press("Enter");
  await form.getByLabel("Địa điểm").press("Enter");
  await expect(form.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await form.getByLabel("Địa điểm").press("Enter");
  await expect(form).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(await list(page)).toHaveLength(1);
});

test("a timetable that clashes is saved, and the form says with what and when", async ({ page }) => {
  await call(page, "POST", "/events", { title: "Họp lớp", kind: "meeting", start: { date: "2035-01-08", time: "09:00" }, end: { date: "2035-01-08", time: "10:00" } });
  await open(page, `/subjects/${id}`);
  const form = dialog(page, "Thêm thời khóa biểu"), done = dialog(page, "Đã lưu, nhưng trùng giờ");
  await button(page, "Thêm buổi học").click();
  await form.getByLabel("Từ ngày", { exact: true }).fill("01/01/2035");
  await form.getByLabel("Đến ngày", { exact: true }).fill("31/01/2035");
  await choose(page, form, "Thứ", "Thứ Hai");
  await form.getByRole("textbox", { name: "Bắt đầu", exact: true }).fill("07:30");
  await form.getByRole("textbox", { name: "Kết thúc", exact: true }).fill("09:30");
  await button(form, "Lưu thời khóa biểu").click();
  await expect(done.getByRole("listitem")).toHaveText("Sự kiện “Họp lớp”T2, 08/01/2035, 09:00–10:00");
  await expect(done).toContainText("Đã thêm 1 buổi mỗi tuần của “Toán cao cấp”.");
  await looksRight(page, "clashes", "[role=dialog]");
  await button(done, "Đã hiểu").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button(page, "Thêm buổi học")).toBeFocused();
  await expect(card(page).getByRole("listitem")).toHaveCount(1);
  await button(page, "Thêm buổi học").click();
  await expect(form.getByLabel("Từ ngày", { exact: true })).toHaveValue("");
});

test("one session is moved, one is cancelled and restored, and the others stay", async ({ page }) => {
  const [series] = await seed(page);
  await sessions(page);
  const sent = writes(page);
  await pick(page, "2035-01-08", "Chỉ buổi này");
  const form = dialog(page, "Sửa một buổi");
  await form.getByLabel("Ngày", { exact: true }).fill("09/01/2035");
  await form.getByRole("textbox", { name: "Bắt đầu", exact: true }).fill("15:30");
  await form.getByRole("textbox", { name: "Kết thúc", exact: true }).fill("17:30");
  await button(form, "Lưu thay đổi").click();
  await expect(toast(page)).toContainText("Đã lưu buổi T2, 08/01/2035");
  await expect(row(page, "2035-01-08")).toContainText("T3, 09/01/2035, 15:30–17:30");
  await expect(row(page, "2035-01-08")).toContainText("Đã dời");
  expect(sent).toMatchObject([{ method: "PATCH", version: '"1"', body: { scope: "one", occurrenceDate: "2035-01-08", patch: { start: { date: "2035-01-09", time: "15:30" }, end: { date: "2035-01-09", time: "17:30" } } } }]);

  await pick(page, "2035-01-15", "Chỉ buổi này", "Hủy hoặc xóa buổi");
  await expect(row(page, "2035-01-15")).toContainText("Đã hủy");
  expect((await get(page, series!.id)).exceptions.map(({ occurrenceDate, action }) => [occurrenceDate, action])).toEqual([["2035-01-08", "moved"], ["2035-01-15", "cancelled"]]);
  // Later on, from the list, by keyboard.
  await page.reload();
  await sessions(page);
  await row(page, "2035-01-15").getByRole("button", { name: "Khôi phục buổi T2, 15/01/2035" }).press("Enter");
  await expect(row(page, "2035-01-15")).not.toContainText("Đã hủy");
  await expect(row(page, "2035-01-15")).toContainText("T2, 15/01/2035, 07:30–09:30");
  // At once, from the message.
  await pick(page, "2035-01-22", "Chỉ buổi này", "Hủy hoặc xóa buổi");
  await expect(row(page, "2035-01-22")).toContainText("Đã hủy");
  await button(page, "Hoàn tác").click();
  await expect(row(page, "2035-01-22")).not.toContainText("Đã hủy");
  expect((await get(page, series!.id)).exceptions.filter(({ action }) => action === "cancelled")).toEqual([]);
});

test("from one session on: the message says from when, and how many changed sessions were lost", async ({ page }) => {
  const [series] = await seed(page);
  await call(page, "DELETE", `/event-series/${series!.id}`, { scope: "one", occurrenceDate: "2035-01-22" }, 1);
  await sessions(page);
  await pick(page, "2035-01-15", "Buổi này và các buổi sau");
  const form = dialog(page, "Sửa từ buổi này trở đi");
  await choose(page, form, "Thứ", "Thứ Tư");
  await button(form, "Lưu thay đổi").click();
  await expect(toast(page)).toContainText("Áp dụng từ buổi T4, 17/01/2035. 1 buổi từng được dời, hủy hoặc đổi địa điểm riêng đã mất thay đổi đó.");
  await expect(form).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card(page).getByRole("listitem")).toHaveText([/Thứ Hai.*01\/01\/2035 – 14\/01\/2035/, /Thứ Tư.*17\/01\/2035 – 31\/01\/2035/]);
});

test("all sessions: edited from the menu of the timetable, deleted from it, and the focus is not lost", async ({ page }) => {
  await seed(page);
  await open(page, `/subjects/${id}`);
  await button(page, "Tùy chọn cho Thứ Hai, 07:30–09:30").click();
  await page.getByRole("menuitem", { name: "Sửa tất cả các buổi" }).click();
  const form = dialog(page, "Sửa tất cả các buổi");
  await form.getByLabel("Địa điểm").fill("B1-204");
  await button(form, "Lưu thay đổi").click();
  await expect(toast(page)).toContainText("Áp dụng từ buổi T2, 01/01/2035.");
  await expect(card(page)).toContainText("B1-204 · Mỗi tuần");
  await button(page, "Tùy chọn cho Thứ Hai, 07:30–09:30").click();
  await page.getByRole("menuitem", { name: "Xóa tất cả các buổi" }).click();
  await button(dialog(page, "Xóa tất cả các buổi?"), "Xóa").click();
  await expect(card(page)).toContainText("Chưa có buổi học nào.");
  await expect(card(page)).toBeFocused();
  expect(await list(page)).toEqual([]);
});

test("deleting from one session on keeps the earlier ones, and deleting all says that the series is gone", async ({ page }) => {
  await seed(page);
  await sessions(page);
  await pick(page, "2035-01-15", "Buổi này và các buổi sau", "Hủy hoặc xóa buổi");
  await expect(page.locator("[data-session]")).toHaveCount(2);
  await pick(page, "2035-01-08", "Tất cả các buổi", "Hủy hoặc xóa buổi");
  await expect(dialog(page, "Các buổi")).toContainText("Lịch này không còn nữa");
  expect(await list(page)).toEqual([]);
});

test("a series changed elsewhere: typing stays through a change, the save meets a conflict, and the person chooses", async ({ page }) => {
  const [series] = await seed(page);
  await sessions(page);
  await pick(page, "2035-01-15", "Tất cả các buổi");
  const form = dialog(page, "Sửa tất cả các buổi");
  await form.getByLabel("Địa điểm").fill("Phòng của tôi");
  // Announced by the sync channel: every query is loaded again while the form is open.
  const again = page.waitForResponse((r) => r.url().endsWith("/event-series") && r.request().method() === "GET");
  await call(page, "PATCH", `/event-series/${series!.id}`, { scope: "all", patch: { location: "Phòng khác", notes: "Mang máy tính" } }, 1);
  await again;
  await expect(form.getByLabel("Địa điểm")).toHaveValue("Phòng của tôi");
  await expect(form.getByLabel("Ghi chú")).toHaveValue("");
  await button(form, "Lưu thay đổi").click();
  await expect(form.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(form.getByLabel("Địa điểm")).toHaveValue("Phòng của tôi");
  await expect(form.getByLabel("Ghi chú")).toHaveValue("Mang máy tính");
  await button(form, "Giữ nội dung của tôi").click();
  await button(form, "Lưu thay đổi").click();
  await expect(form).toHaveCount(0);
  expect(await get(page, series!.id)).toMatchObject({ location: "Phòng của tôi", notes: "Mang máy tính", version: 3 });
});

test("deleting a series that changed elsewhere asks once more", async ({ page }) => {
  const [series] = await seed(page);
  await sessions(page);
  await page.route("**/api/v1/event-series/*", (route) => (route.request().method() === "DELETE"
    ? call(page, "PATCH", `/event-series/${series!.id}`, { scope: "all", patch: { location: "B2" } }, 1).then(() => route.continue()) : route.continue()), { times: 1 });
  await row(page, "2035-01-15").getByRole("button", { name: "Hủy hoặc xóa buổi" }).click();
  await button(page, "Xóa").click();
  const question = dialog(page, "Xóa buổi nào?");
  await expect(question.getByRole("alert")).toContainText("Lịch này vừa được sửa ở nơi khác.");
  await button(question, "Xóa").click();
  await expect(question).toHaveCount(0);
  await expect(row(page, "2035-01-15")).toContainText("Đã hủy");
});

test("loading, and an error with a way to try again", async ({ page }) => {
  await seed(page);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/event-series", async (route) => { await held; await route.fulfill({ status: 500, json: { error: { code: "INTERNAL" } } }); });
  await open(page, `/subjects/${id}`);
  await expect(page.getByRole("status", { name: "Đang tải thời khóa biểu" })).toBeVisible();
  release();
  await expect(page.getByText("Chưa tải được thời khóa biểu")).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/api/v1/event-series");
  await button(card(page), "Thử lại").click();
  await expect(card(page).getByRole("listitem")).toHaveCount(1);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the timetable and its forms are readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const [series] = await seed(page, [MONDAY, { ...MONDAY, weekday: 4, intervalWeeks: 2, location: "Phòng thí nghiệm có một cái tên khá dài để xem nó xuống dòng ra sao" }]);
    await call(page, "DELETE", `/event-series/${series!.id}`, { scope: "one", occurrenceDate: "2035-01-22" }, 1);
    await call(page, "PATCH", `/event-series/${series!.id}`, { scope: "one", occurrenceDate: "2035-01-15", patch: { start: { date: "2035-01-16", time: "13:00" }, end: { date: "2035-01-16", time: "15:00" } } }, 2);
    await everySize(page, `/subjects/${id}`, () => expect(card(page).getByRole("listitem")).toHaveCount(2));
    for (const size of [360, 1024, 1440]) {
      // High enough for the whole form: a field that is half scrolled away cannot be measured.
      await page.setViewportSize({ width: size, height: 2200 });
      await sessions(page);
      await looksRight(page, `sessions ${size} px`, "[role=dialog]");
      await row(page, "2035-01-08").getByRole("button", { name: "Hủy hoặc xóa buổi" }).click();
      await looksRight(page, `scope ${size} px`, "[role=dialog]:not([aria-hidden=true])");
      await button(page, "Hủy").click();
      await pick(page, "2035-01-08", "Tất cả các buổi");
      await looksRight(page, `rule ${size} px`, "[role=dialog]:not([aria-hidden=true])");
      await open(page, `/subjects/${id}`);
      await button(page, "Thêm buổi học").click();
      await button(page, "Thêm buổi").click();
      await button(page, "Lưu thời khóa biểu").click();
      await looksRight(page, `timetable ${size} px`, "[role=dialog]");
    }
  });
}
