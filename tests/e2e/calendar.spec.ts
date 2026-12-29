import { expect, test, type Page } from "@playwright/test";
import type { BlockDTO, CalendarItem, EventDTO } from "../../src/modules/calendar/domain";
import type { SeriesDetail } from "../../src/modules/calendar/eventForm";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The device is a night away from the profile, which is in Vietnam.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/settings");
});

// 08/01/2035 is a Monday.
const MON = "2035-01-08", TUE = "2035-01-09", WED = "2035-01-10", FRI = "2035-01-12";
const WEEK = `/calendar?view=week&day=${MON}`, MONTH = `/calendar?view=month&day=${MON}`;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const box = (page: Page, name: string) => page.getByRole("dialog").getByRole("textbox", { name, exact: true });
const toast = (page: Page) => page.locator(".toast");
const items = (page: Page, text: string, date?: string) => page.locator(`${date ? `[data-date="${date}"] ` : ""}[data-item]`).filter({ hasText: text });
const at = (date: string, time: string) => ({ date, time });
const span = (date: string, from: string, to: string) => ({ start: at(date, from), end: at(date, to) });
const makeTask = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const makeEvent = (page: Page, more = {}) => call<EventDTO>(page, "POST", "/events", { title: "Họp nhóm", kind: "meeting", ...span(MON, "09:00", "10:00"), ...more });
const makeBlock = async (page: Page, title: string, when: object, more = {}) => call<BlockDTO>(page, "POST", "/time-blocks", { taskId: (await makeTask(page, title, more)).id, ...when });
const makeSeries = async (page: Page, more = {}) => (await call<{ series: { id: string }[] }>(page, "POST", "/event-series", { title: "Toán", kind: "class", ...more,
  sessions: [{ weekday: 1, localStart: "07:30", localEnd: "09:30", startDate: "2035-01-01", endDate: "2035-01-31", intervalWeeks: 1 }] })).series[0]!.id;
const starts = async (page: Page, from = "2035-01-01", to = "2035-02-04") =>
  (await call<CalendarItem[]>(page, "GET", `/calendar?from=${from}&to=${to}&kinds=class`)).map(({ startAt }) => new Date(Date.parse(startAt) + 7 * 3_600_000).toISOString().slice(0, 16));

/** The middle of the half hour that starts at `time`, in the column of `date`. */
async function slot(page: Page, date: string, time: string) {
  const row = page.locator(`[data-time="${time}:00"]`).last();
  await row.scrollIntoViewIfNeeded();
  const line = (await row.boundingBox())!, column = (await page.locator(`[role=cell][data-date="${date}"]`).last().boundingBox())!;
  return { x: column.x + column.width / 2, y: line.y + 6 };
}
/** Takes hold of an item near its top, in the first quarter of an hour, and lets it go in the slot. */
async function drag(page: Page, text: string, date: string, time: string) {
  const to = await slot(page, date, time), from = (await items(page, text).first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + 6);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test("a subject's two sessions a week, added in one form, are there in the first and the last week; cancelling one leaves the others", async ({ page }) => {
  await call(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  await open(page, `/calendar?view=week&day=2035-01-01`);
  await expect(page.getByText("Chưa có mục nào.")).toBeVisible();
  await button(page, "Thêm").click();
  await page.getByRole("menuitem", { name: "Lịch học mỗi tuần" }).click();
  const form = dialog(page, "Thêm thời khóa biểu");
  const choose = async (scope: typeof form, field: string, option: string) => { await scope.getByRole("combobox", { name: field }).click(); await page.getByRole("option", { name: option, exact: true }).click(); };
  await choose(form, "Môn học", "Toán cao cấp");
  await form.getByLabel("Từ ngày", { exact: true }).fill("01/01/2035");
  await form.getByLabel("Đến ngày", { exact: true }).fill("30/03/2035");
  for (const [n, day, from, to] of [[1, "Thứ Hai", "07:30", "09:30"], [2, "Thứ Năm", "13:00", "15:00"]] as const) {
    if (n === 2) await form.getByRole("button", { name: "Thêm buổi", exact: true }).click();
    const session = form.getByRole("group", { name: `Buổi ${n}` });
    await choose(session, "Thứ", day);
    await session.getByRole("textbox", { name: "Bắt đầu", exact: true }).fill(from);
    await session.getByRole("textbox", { name: "Kết thúc", exact: true }).fill(to);
  }
  await button(page, "Lưu thời khóa biểu").click();
  await expect(items(page, "Buổi học: Toán cao cấp, 07:30–09:30", "2035-01-01")).toBeVisible();
  await expect(items(page, "Buổi học: Toán cao cấp, 13:00–15:00", "2035-01-04")).toBeVisible();
  await expect(items(page, "Toán cao cấp")).toHaveCount(2);

  // One is cancelled, by way of the list of its sessions.
  await items(page, "07:30–09:30").click();
  await button(page, "Hủy, xóa hoặc khôi phục buổi").click();
  await page.locator('[data-session="2035-01-01"]').getByRole("button", { name: "Hủy hoặc xóa buổi" }).click();
  await button(page, "Xóa").click();
  await expect(toast(page).filter({ hasText: "Đã hủy buổi" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(items(page, "Toán cao cấp")).toHaveCount(1);
  await open(page, "/calendar?view=week&day=2035-03-26");
  await expect(items(page, "Toán cao cấp", "2035-03-26")).toBeVisible();
  await expect(items(page, "Toán cao cấp", "2035-03-29")).toBeVisible();
  await button(page, "Khoảng sau").click();
  await expect(page.getByText("Chưa có mục nào.")).toBeVisible();
  await expect(items(page, "Toán cao cấp")).toHaveCount(0);
});

test("every kind has its own icon and name; hours and weeks are those of the profile, not of the device", async ({ page }) => {
  const task = await makeTask(page, "Nộp báo cáo", { due: at(MON, "23:59") });
  await call(page, "POST", "/time-blocks", { taskId: task.id, ...span(MON, "14:00", "15:30") });
  await makeEvent(page);
  await makeEvent(page, { title: "Thi giữa kỳ", kind: "exam", ...span(TUE, "00:30", "02:00"), location: "Hội trường A" });
  await makeSeries(page);
  await open(page, WEEK);
  for (const [name, date] of [["Phiên làm việc: Nộp báo cáo, 14:00–15:30", MON], ["Sự kiện: Họp nhóm, 09:00–10:00", MON],
    ["Lịch thi: Thi giữa kỳ, 00:30–02:00, Hội trường A, Đã khóa", TUE], ["Buổi học: Toán, 07:30–09:30", MON]] as const) await expect(page.locator(`[data-date="${date}"]`).getByRole("button", { name })).toHaveCount(1);
  const icons = await page.locator("[data-item]").evaluateAll((all) => all.map((el) => el.querySelector("svg")!.innerHTML));
  expect(new Set(icons).size).toBe(4);
  await expect(items(page, "Hạn chót")).toHaveCount(0);
  const line = (await page.locator('[data-time="14:00:00"]').last().boundingBox())!, block = (await items(page, "Phiên làm việc").boundingBox())!;
  expect(Math.abs(line.y - block.y)).toBeLessThan(3);
  const days = page.getByRole("columnheader");
  await expect(days.first()).toContainText("T2 08/01");
  const { version } = await call<{ version: number }>(page, "GET", "/me");
  await call(page, "PATCH", "/me", { weekStart: 0 }, version);
  await open(page, WEEK);
  await expect(days.first()).toContainText("CN 07/01");
  await expect(items(page, "Họp nhóm", MON)).toBeVisible();
});

test("a work session and an event are dragged and resized, and what is sent is the new time of the profile", async ({ page }) => {
  const block = await makeBlock(page, "Ôn chương 3", span(MON, "10:00", "11:00")), event = await makeEvent(page, span(MON, "13:00", "14:00"));
  await open(page, WEEK);
  const sent = writes(page);
  await drag(page, "Ôn chương 3", WED, "14:00");
  await expect(items(page, "14:00–15:00", WED)).toBeVisible();
  await expect(toast(page)).toContainText("Sang T4, 10/01/2035, 14:00–15:00.");
  await drag(page, "Họp nhóm", FRI, "08:30");
  await expect(items(page, "Họp nhóm, 08:30–09:30", FRI)).toBeVisible();
  await expect(toast(page)).toHaveCount(2);

  // The slot first: it may have to scroll into view.
  const to = await slot(page, FRI, "10:30"), edge = (await items(page, "Họp nhóm").boundingBox())!;
  await page.mouse.move(edge.x + 40, edge.y + edge.height - 1);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(items(page, "Họp nhóm, 08:30–10:45", FRI)).toBeVisible();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent).toMatchObject([
    { method: "PATCH", path: `/time-blocks/${block.id}`, body: span(WED, "14:00", "15:00"), version: '"1"' },
    { method: "PATCH", path: `/events/${event.id}`, body: span(FRI, "08:30", "09:30"), version: '"1"' },
    { method: "PATCH", path: `/events/${event.id}`, body: span(FRI, "08:30", "10:45"), version: '"2"' },
  ]);
  await page.reload();
  await expect(items(page, "Ôn chương 3, 14:00–15:00", WED)).toBeVisible();
  // In a month the day changes and the hours stay.
  await open(page, MONTH);
  await items(page, "Họp nhóm", FRI).dragTo(page.locator(`[role=cell][data-date="2035-01-18"]`));
  await expect(items(page, "Họp nhóm, 08:30–10:45", "2035-01-18")).toBeVisible();
  await expect.poll(async () => (await call<EventDTO>(page, "GET", `/events/${event.id}`)).startAt).toBe("2035-01-18T01:30:00.000Z");
});

test("locked items and exams stay where they are, and a deadline is not on the grid", async ({ page }) => {
  const block = await makeBlock(page, "Ôn chương 3", span(MON, "10:00", "11:00"), { due: at(FRI, "17:00") });
  await call(page, "PATCH", `/time-blocks/${block.id}`, { locked: true }, 1);
  await makeEvent(page, { title: "Thi giữa kỳ", kind: "exam", ...span(MON, "13:00", "14:00") });
  await makeEvent(page);
  await open(page, WEEK);
  const sent = writes(page);
  for (const name of ["Phiên làm việc: Ôn chương 3", "Lịch thi"]) await drag(page, name, WED, "08:00");
  await expect(toast(page)).toContainText("Giờ thi luôn khóa trên lịch");
  await expect(items(page, "Thi giữa kỳ, 13:00–14:00", MON)).toBeVisible();
  await expect(items(page, "Ôn chương 3, 10:00–11:00", MON)).toBeVisible();
  await expect(items(page, "Hạn chót")).toHaveCount(0);
  const from = (await items(page, "Họp nhóm").boundingBox())!, row = (await page.locator(`[role=cell][data-date="${WED}"]`).first().boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + 6);
  await page.mouse.down();
  await page.mouse.move(row.x + 40, row.y + 8, { steps: 8 });
  await page.mouse.up();
  await expect(items(page, "Họp nhóm, 09:00–10:00", MON)).toBeVisible();
  expect(sent).toEqual([]);
});

test("a move that cannot be saved goes back and says why", async ({ page }) => {
  await makeBlock(page, "Ôn chương 3", span(MON, "10:00", "11:00"));
  await makeBlock(page, "Làm đề", span(WED, "14:00", "15:00"));
  const event = await makeEvent(page, span(MON, "13:00", "14:00"));
  await open(page, WEEK);
  await drag(page, "Ôn chương 3", WED, "14:30"); // two work sessions may not overlap
  await expect(toast(page)).toContainText("Chưa dời được “Ôn chương 3”");
  await expect(items(page, "Ôn chương 3, 10:00–11:00", MON)).toBeVisible();
  await expect(items(page, "Ôn chương 3", WED)).toHaveCount(0);

  await page.route(`**/api/v1/events/${event.id}`, (route) => route.abort());
  await drag(page, "Họp nhóm", FRI, "08:00");
  await expect(toast(page).filter({ hasText: "Không kết nối được" })).toBeVisible();
  await expect(items(page, "Họp nhóm, 13:00–14:00", MON)).toBeVisible();
  await page.unroute(`**/api/v1/events/${event.id}`);

  // Changed elsewhere, and this page has not heard of it yet.
  await page.route("**/api/v1/calendar?**", (route) => route.abort());
  await call(page, "PATCH", `/events/${event.id}`, { title: "Họp đã đổi tên" }, 1);
  await drag(page, "Họp nhóm", FRI, "08:00");
  await expect(toast(page).filter({ hasText: "vừa được sửa ở nơi khác" })).toBeVisible();
  await expect(items(page, "Họp nhóm, 13:00–14:00", MON)).toBeVisible();
});

test("dragging a session asks which ones: giving up puts it back, one moves alone, the following ones move together", async ({ page }) => {
  const id = await makeSeries(page);
  await open(page, WEEK);
  const question = dialog(page, "Dời buổi nào?"), sent = writes(page);
  await drag(page, "Toán", TUE, "13:00");
  await expect(question).toContainText("Toán, sang T3, 09/01/2035, 13:00–15:00");
  await expect(items(page, "Toán, 13:00–15:00", TUE)).toHaveCount(1);
  await button(page, "Hủy").click();
  await expect(question).toHaveCount(0);
  await expect(items(page, "Toán, 07:30–09:30", MON)).toBeVisible();
  expect(sent).toEqual([]);

  await drag(page, "Toán", TUE, "13:00");
  await button(page, "Dời").click();
  await expect(toast(page)).toContainText("Đã dời “Toán”");
  await expect(items(page, "Toán, 13:00–15:00", TUE)).toBeVisible();
  expect(sent).toMatchObject([{ path: `/event-series/${id}`, version: '"1"', body: { scope: "one", occurrenceDate: MON, patch: span(TUE, "13:00", "15:00") } }]);
  expect(await starts(page)).toEqual(["2035-01-01T07:30", "2035-01-09T13:00", "2035-01-15T07:30", "2035-01-22T07:30", "2035-01-29T07:30"]);

  await open(page, `/calendar?view=week&day=2035-01-15`);
  await drag(page, "Toán", "2035-01-17", "10:00");
  await page.getByRole("radio", { name: "Buổi này và các buổi sau" }).click();
  await button(page, "Dời").click();
  await expect(items(page, "Toán, 10:00–12:00", "2035-01-17")).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(await starts(page)).toEqual(["2035-01-01T07:30", "2035-01-09T13:00", "2035-01-17T10:00", "2035-01-24T10:00", "2035-01-31T10:00"]);

  // A weekly rule cannot follow a session into another week.
  await open(page, MONTH);
  await items(page, "Toán", "2035-01-24").dragTo(page.locator(`[role=cell][data-date="2035-02-01"]`));
  await expect(question).toContainText("Chỉ buổi này được dời");
  await expect(question.getByRole("radio")).toHaveCount(0);
  await button(page, "Dời").click();
  await expect(items(page, "Toán, 10:00–12:00", "2035-02-01")).toBeVisible();
});

test("a conflict while the question is open: the newest version is loaded, and a second press moves the session", async ({ page }) => {
  const id = await makeSeries(page);
  await open(page, WEEK);
  await drag(page, "Toán", TUE, "13:00");
  await expect(dialog(page, "Dời buổi nào?")).toBeVisible();
  await page.route("**/api/v1/calendar?**", (route) => route.abort()); // the page does not hear of the change
  await call(page, "PATCH", `/event-series/${id}`, { scope: "all", patch: { location: "B1" } }, 1);
  await page.waitForTimeout(500);
  await page.unroute("**/api/v1/calendar?**");
  await button(page, "Dời").click();
  await expect(toast(page).or(page.getByRole("alert").filter({ hasText: "vừa được sửa ở nơi khác" }))).toBeVisible();
  if (await dialog(page, "Dời buổi nào?").isVisible()) await button(page, "Dời").click();
  await expect(items(page, "Toán, 13:00–15:00, B1", TUE)).toBeVisible();
});

test("pressing an item opens its form, and a task of the column its page; going back shows the same week with the same filter", async ({ page }) => {
  const task = await makeTask(page, "Nộp báo cáo", { due: at(MON, "17:00") });
  await call(page, "POST", "/time-blocks", { taskId: task.id, ...span(MON, "14:00", "15:30") });
  await makeEvent(page);
  await makeSeries(page);
  await open(page, `${WEEK}&kinds=event,class,block`);
  await items(page, "Phiên làm việc").click();
  await expect(dialog(page, "Sửa phiên")).toContainText("Nộp báo cáo");
  await page.keyboard.press("Escape");
  await items(page, "Sự kiện").click();
  await expect(box(page, "Tên sự kiện")).toHaveValue("Họp nhóm");
  await page.keyboard.press("Escape");
  await items(page, "Buổi học").click();
  await expect(dialog(page, "Sửa buổi nào?")).toContainText("Toán, T2, 08/01/2035, 07:30–09:30");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Nhiệm vụ", exact: true }).or(page.getByRole("region", { name: "Nhiệm vụ trong ngày" })).first().waitFor();
  if (await page.getByRole("button", { name: "Nhiệm vụ", exact: true }).isVisible()) await button(page, "Nhiệm vụ").click();
  await page.getByRole("link", { name: /Nộp báo cáo/ }).locator("visible=true").click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
  await page.goBack();
  await expect(items(page, "Phiên làm việc", MON)).toBeVisible();
  await expect(button(page, "Lọc, đang chọn 3")).toBeVisible();
});

test("an empty slot starts an event at that time; a day of a month starts one without a time", async ({ page }) => {
  await open(page, WEEK);
  const { x, y } = await slot(page, WED, "15:30");
  await page.mouse.click(x, y);
  await expect(box(page, "Tên sự kiện")).toBeFocused();
  await expect(box(page, "Ngày")).toHaveValue("10/01/2035");
  await expect(box(page, "Bắt đầu")).toHaveValue("15:30");
  await expect(box(page, "Kết thúc")).toHaveValue("16:30");
  await page.keyboard.type("Đá bóng");
  await page.keyboard.press("Enter");
  await expect(items(page, "Đá bóng, 15:30–16:30", WED)).toBeVisible();
  await open(page, MONTH);
  await page.locator(`[role=cell][data-date="${FRI}"]`).click({ position: { x: 60, y: 60 } });
  await expect(box(page, "Ngày")).toHaveValue("12/01/2035");
  await expect(box(page, "Bắt đầu")).toHaveValue("");
});

test("by keyboard: an item is opened, moved through its form, and keeps the focus where it went; the hours scroll", async ({ page }) => {
  await makeEvent(page);
  await open(page, WEEK);
  await items(page, "Họp nhóm").focus();
  await page.keyboard.press("Enter");
  await expect(box(page, "Tên sự kiện")).toHaveValue("Họp nhóm");
  await box(page, "Ngày").fill("10/01/2035");
  await box(page, "Bắt đầu").fill("11:00");
  await box(page, "Kết thúc").fill("12:00");
  await page.keyboard.press("Enter");
  await expect(items(page, "Họp nhóm, 11:00–12:00", WED)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(items(page, "Họp nhóm")).toBeFocused();
  // A change from elsewhere draws the item again, under the focus.
  const [{ sourceId, version }] = await call<CalendarItem[]>(page, "GET", `/calendar?from=${WED}&to=${WED}`) as [CalendarItem];
  await call(page, "PATCH", `/events/${sourceId}`, { location: "B1" }, version);
  await expect(items(page, "Họp nhóm, 11:00–12:00, B1")).toBeFocused();

  await expect(page.locator('[data-time="23:00:00"]').last()).not.toBeInViewport();
  await page.getByRole("rowheader", { name: "Giờ" }).focus();
  await page.keyboard.press("End");
  await expect(page.locator('[data-time="23:00:00"]').last()).toBeInViewport();
  await page.getByRole("link", { name: /T4 10.01/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Thứ Tư, 10/01/2035")).toBeVisible();
});

test("filters by kind and by subject; a subject hides what belongs to none", async ({ page }) => {
  const { id: subjectId } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  await makeEvent(page, { subjectId });
  await makeEvent(page, { title: "Khám răng", ...span(TUE, "09:00", "10:00") });
  await makeSeries(page, { subjectId });
  await open(page, WEEK);
  await expect(page.locator("[data-item]")).toHaveCount(3);
  await button(page, "Lọc").click();
  await page.getByRole("checkbox", { name: "Sự kiện" }).click();
  await expect(page.locator("[data-item]")).toHaveCount(2);
  await page.getByRole("checkbox", { name: "Toán cao cấp" }).click();
  await expect(page.locator("[data-item]")).toHaveCount(1);
  await expect(items(page, "Họp nhóm")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("[data-item]")).toHaveCount(1);
  await button(page, "Lọc, đang chọn 2").click();
  await page.getByRole("checkbox", { name: "Sự kiện" }).click();
  await page.getByRole("checkbox", { name: "Lịch thi" }).click();
  await expect(page.getByText("Không có mục nào khớp bộ lọc.")).toBeVisible();
  await button(page, "Bỏ lọc").click();
  await expect(page.locator("[data-item]")).toHaveCount(3);
});

test("back, forward, today and every view, each asking for no more days than it shows", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { const url = new URL(r.url()); if (url.pathname.endsWith("/v1/calendar")) asked.push(`${url.searchParams.get("from")} ${url.searchParams.get("to")}`); });
  await open(page, WEEK);
  await expect(page.getByText("08/01 – 14/01/2035")).toBeVisible();
  await button(page, "Khoảng sau").click();
  await expect(page.getByText("15/01 – 21/01/2035")).toBeVisible();
  await expect(page.getByRole("link", { name: "T2 15/01: Thứ Hai, 15/01/2035" })).toBeVisible();
  await button(page, "Khoảng sau").dblclick(); // two quick presses are two weeks
  await expect(page.getByText("29/01 – 04/02/2035")).toBeVisible();
  for (let i = 0; i < 3; i++) await button(page, "Khoảng trước").click();
  for (const [name, title] of [["Tháng", "Tháng 1, 2035"], ["Sắp tới", "08/01 – 04/02/2035"], ["Ngày", "Thứ Hai, 08/01/2035"]] as const) {
    await page.getByRole("radio", { name }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  await expect.poll(() => asked.filter((range) => !/^2035-01-(15|22|29)/.test(range))).toEqual(["2035-01-08 2035-01-14", "2035-01-01 2035-02-11", "2035-01-08 2035-02-04", "2035-01-08 2035-01-08"]);
  await button(page, "Hôm nay").click();
  await expect(button(page, "Hôm nay")).toHaveCount(0);
  const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
  await expect(page.locator("p").filter({ hasText: today }).first()).toBeVisible();
});

test("a work session without a place is not in the calendar, which says where it is", async ({ page }) => {
  const task = await makeTask(page, "Vẽ sơ đồ"), when = span(MON, "09:00", "10:00");
  await call(page, "POST", "/time-blocks", { taskId: task.id, ...when });
  const done = await call<TaskDTO>(page, "POST", `/tasks/${task.id}/transition`, { to: "completed" }, task.version);
  await makeBlock(page, "Đọc thêm", when);
  await call(page, "POST", `/tasks/${task.id}/transition`, { to: "todo" }, done.version);
  await open(page, WEEK);
  await expect(items(page, "Đọc thêm")).toHaveCount(1);
  await expect(items(page, "Vẽ sơ đồ")).toHaveCount(0);
  await expect(page.getByText("1 phiên chưa có chỗ trên lịch.")).toBeVisible();
  await page.getByRole("link", { name: "Xếp lại ở Tuần" }).click();
  await expect(page.locator("[data-block]").filter({ hasText: "Vẽ sơ đồ" })).toBeVisible();
});

test("on a phone it opens as a list and has a tab; a tap opens the item", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await makeEvent(page, { location: "Phòng B1" });
  await open(page, `/calendar?day=${MON}`);
  await expect(page.locator(".tab-bar .tab-bar__item")).toHaveText(["Hôm nay", "Lịch", "Task", "Hub", "Thêm"]);
  await expect(page.getByRole("radio", { name: "Sắp tới" })).toBeChecked();
  await expect(page.getByRole("listitem", { name: /8 tháng 1/ })).toContainText("Thứ Hai, 08/01/2035");
  await expect(items(page, "Họp nhóm")).toContainText("09:00–10:00 · Sự kiện · Phòng B1");
  await items(page, "Họp nhóm").click();
  await expect(box(page, "Tên sự kiện")).toHaveValue("Họp nhóm");
});

test("loading, an error with a way to try again, and an empty list", async ({ page }) => {
  for (const view of ["week", "agenda"]) {
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    await page.route("**/api/v1/calendar?**", async (route) => { await held; await route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "x" } } }); });
    await open(page, `/calendar?view=${view}&day=${MON}`);
    await expect(view === "week" ? page.getByText("Đang tải lịch…") : page.getByRole("status", { name: "Đang tải lịch" })).toBeVisible();
    release();
    await expect(page.getByText("Chưa tải được lịch")).toBeVisible({ timeout: 20_000 });
    await page.unroute("**/api/v1/calendar?**");
    await button(page, "Thử lại").click();
    await expect(page.getByText(view === "week" ? "Chưa có mục nào." : "Bốn tuần này chưa có gì")).toBeVisible();
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`every view is readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { id: subjectId } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Vật lý đại cương", color: "grades", newSemester: { name: "Học kỳ 1" } });
    const task = await makeTask(page, "Nộp báo cáo thí nghiệm có một cái tên khá dài", { subjectId, due: at(MON, "12:00") });
    const block = await call<BlockDTO>(page, "POST", "/time-blocks", { taskId: task.id, ...span(MON, "14:00", "15:30") });
    await call(page, "PATCH", `/time-blocks/${block.id}`, { locked: true }, 1);
    await call(page, "POST", "/time-blocks", { taskId: task.id, ...span(MON, "10:00", "11:30") });
    await makeEvent(page, span(MON, "10:30", "11:00"));
    await makeEvent(page, { title: "Thi giữa kỳ", kind: "exam", ...span(TUE, "08:00", "09:30"), location: "Hội trường A" });
    const old = await makeTask(page, "Trả sách", { due: at(TUE, "17:00") });
    await call(page, "POST", `/tasks/${old.id}/transition`, { to: "completed" }, old.version);
    await makeSeries(page, { subjectId });
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      for (const view of ["day", "week", "month", "agenda"]) {
        await open(page, `/calendar?view=${view}&day=${MON}`);
        await expect(page.locator("[data-item]").first()).toBeAttached();
        await looksRight(page, `${view} ${width} px`);
      }
    }
    await page.getByRole("button", { name: "Lọc" }).click();
    await looksRight(page, "filters", "[role=dialog]");
  });
}
