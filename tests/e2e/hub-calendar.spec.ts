import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { BlockDTO, UnscheduledDTO } from "../../src/modules/calendar/domain";
import type { HubCalendarDTO, HubEventDTO, HubTaskDTO, MilestoneDTO, SprintDTO, WorkDTO } from "../../src/modules/hub-tasks/domain";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { addDays, localParts, weekdayOf } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";

// Runs on the production build with the real API. The accounts and their hubs are made here and removed at the end.
test.afterAll(removeUsers);

// 08/01/2035 is a Monday.
const MON = "2035-01-08", TUE = "2035-01-09", WED = "2035-01-10", THU = "2035-01-11", FRI = "2035-01-12";
const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).locator("visible=true");
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const toast = (page: Page) => page.locator(".toast");
const items = (page: Page, text: string | RegExp, date?: string) => page.locator(`${date ? `[data-date="${date}"] ` : ""}[data-item]`).filter({ hasText: text });
const at = (date: string, time: string) => ({ date, time });
const span = (date: string, from: string, to: string) => ({ start: at(date, from), end: at(date, to) });
const days = (from: string, to: string) => ({ start: at(from, "00:00"), end: at(to, "23:59") });
const address = (page: Page) => new URL(page.url()).searchParams;

async function pair(page: Page, browser: Browser, baseURL: string) {
  const [a, b] = await people(browser, baseURL, ["Lê An", "Trần Bình"]) as [Person, Person];
  const { id } = await hubOf([a, b], "Đồ án Nhúng");
  await page.context().addCookies(await a.context.cookies());
  return {
    a, b, id, url: (query: string) => `/hubs/${id}?tab=calendar&${query}`,
    task: (title: string, more = {}) => call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title, ...more }),
    meeting: (more = {}) => call<HubEventDTO>(a, "POST", `/hubs/${id}/events`, { title: "Chốt mạch", ...span(TUE, "09:00", "10:00"), ...more }),
    work: () => call<WorkDTO>(a, "GET", `/hubs/${id}/work`),
    meetings: async () => (await call<HubCalendarDTO>(a, "GET", `/hubs/${id}/calendar?from=2035-01-01&to=2035-01-31`)).meetings,
  };
}
const forMe = (person: Person) => ({ assignees: [{ userId: person.id }] });

/** From near the start of one thing to a point, as a hand does. */
async function dragTo(page: Page, from: Locator, to: { x: number; y: number }) {
  await expect(from).toHaveCount(1); // where a day has no room for all, or while it is measured, an item is there twice
  const box = (await from.boundingBox())!;
  await page.mouse.move(box.x + Math.min(box.width / 2, 60), box.y + 6);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.waitForTimeout(80);
  await page.mouse.up();
}
async function cell(page: Page, date: string) {
  await expect(page.locator("[data-item]").locator("visible=true").first()).toBeVisible(); // the days move a little when the items come
  const box = (await page.locator(`[role=cell][data-date="${date}"]`).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 60) };
}
async function slot(page: Page, date: string, time: string) {
  const row = page.locator(`[data-time="${time}:00"]`).last();
  await row.scrollIntoViewIfNeeded();
  const line = (await row.boundingBox())!, column = (await page.locator(`[role=cell][data-date="${date}"]`).last().boundingBox())!;
  return { x: column.x + column.width / 2, y: line.y + 6 };
}

test("every kind has its own word and icon, and what is in the address is what is shown", async ({ page, browser, baseURL }) => {
  const { a, b, id, url, task, meeting } = await pair(page, browser, baseURL!);
  const { id: sprintId } = await call<SprintDTO>(a, "POST", `/hubs/${id}/sprints`, { name: "Sprint 1", startOn: MON, endOn: "2035-01-21" });
  await call<MilestoneDTO>(a, "POST", `/hubs/${id}/milestones`, { title: "Nộp giữa kỳ", dueOn: FRI });
  await task("Vẽ mạch", { ...forMe(b), sprintId, planned: days(MON, WED), due: at(THU, "17:00"), priority: "high" });
  await task("Viết báo cáo", { due: at(FRI, "20:00") });
  await meeting({ location: "Thư viện", link: "https://meet.google.com/abc" });
  // Something of a person's own never shows in the hub.
  await call(b, "POST", "/events", { title: "Đi khám răng", kind: "other", ...span(TUE, "09:00", "10:00") });

  await open(page, url(`view=week&day=${MON}`));
  await expect(page.getByRole("navigation", { name: "Mục của Hub" }).getByRole("link", { name: "Lịch" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Sprint: Sprint 1, T2, 08/01 – CN, 21/01", "Việc dự kiến: Vẽ mạch, T2, 08/01 – T4, 10/01, người làm: Trần Bình", "Hạn: Vẽ mạch, 17:00, người làm: Trần Bình", "Hạn: Viết báo cáo, 20:00",
    "Mốc: Nộp giữa kỳ", "Lịch họp: Chốt mạch, 09:00–10:00, Thư viện, phòng họp ở meet.google.com"]) await expect(items(page, name)).toHaveCount(1);
  await expect(items(page, "Đi khám răng")).toHaveCount(0);
  const icons = await page.locator("[data-item]").evaluateAll((all) => all.map((el) => el.querySelector("svg")!.innerHTML));
  expect(new Set(icons).size).toBe(5);

  // Filters are for tasks; what belongs to everybody stays.
  await button(page, "Lọc").click();
  await page.getByRole("checkbox", { name: "Trần Bình" }).click();
  await page.keyboard.press("Escape");
  await expect(items(page, "Viết báo cáo")).toHaveCount(0);
  await expect(items(page, "Vẽ mạch")).toHaveCount(2);
  await expect(items(page, "Chốt mạch")).toHaveCount(1);
  expect(address(page).get("who")).toBe(b.id);
  expect(address(page).get("tab")).toBe("calendar");
  await button(page, /Đang xem/).click();
  await page.getByRole("menuitemcheckbox", { name: "Backlog" }).click();
  await expect(items(page, "Vẽ mạch")).toHaveCount(0);
  await expect(items(page, "Sprint 1")).toHaveCount(0);
  await page.reload();
  await expect(items(page, "Chốt mạch")).toBeVisible();
  await expect(items(page, "Vẽ mạch")).toHaveCount(0);

  // The agenda names a stretch of days once, with everything in words.
  await open(page, url(`view=agenda&day=${TUE}`));
  await expect(items(page, "Vẽ mạch")).toHaveCount(2);
  await expect(items(page, "Sprint 1")).toHaveCount(1);
  await expect(items(page, "Chốt mạch")).toContainText("Phòng họp: meet.google.com");
  await button(page, "Khoảng sau").click();
  await expect(page.getByText("Bốn tuần này chưa có gì")).toBeVisible();
  expect(address(page).get("day")).toBe(addDays(TUE, 28));
  await page.getByRole("radio", { name: "Tháng" }).click();
  await button(page, "Khoảng sau").click();
  await expect(page.getByText("Chưa có gì trong khoảng này.", { exact: false })).toBeVisible();
});

test("a meeting: added, changed and deleted with the keyboard; the link leads out safely, and nobody's own calendar is mentioned", async ({ page, browser, baseURL }) => {
  const { a, b, url, meetings } = await pair(page, browser, baseURL!);
  await call(a, "POST", "/events", { title: "Đi khám răng", kind: "other", ...span(WED, "14:00", "15:00") });
  await open(page, url(`view=week&day=${MON}`));
  await expect(page.getByText("Chưa có gì trong khoảng này.", { exact: false })).toBeVisible();
  await button(page, "Thêm lịch họp").focus();
  await page.keyboard.press("Enter");
  const form = dialog(page, "Thêm lịch họp"), field = (name: string) => page.getByRole("dialog").getByRole("textbox", { name, exact: true });
  await field("Tên buổi họp").fill("Chốt mạch");
  await field("Ngày").fill("10/01/2035");
  await field("Bắt đầu").fill("14:00");
  await field("Kết thúc").fill("15:00");
  await field("Link phòng họp").fill("javascript:alert(1)");
  await page.keyboard.press("Enter");
  await expect(form.getByText("Địa chỉ này chưa đúng", { exact: false })).toBeVisible();
  await expect(field("Link phòng họp")).toBeFocused();
  await field("Link phòng họp").fill("meet.google.com/abc-defg");

  // The answer is lost: what was typed stays, and pressing again does not add a second one.
  const sent = writes(page);
  let lost = false;
  await page.route("**/api/v1/hubs/*/events", async (route) => {
    if (lost) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await page.keyboard.press("Enter");
  await expect(form.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await expect(field("Tên buổi họp")).toHaveValue("Chốt mạch");
  await button(form, "Lưu lịch họp").click();
  await expect(form).toHaveCount(0);
  await expect(toast(page)).toContainText("Đã thêm lịch họp “Chốt mạch”");
  await expect(page.locator("body")).not.toContainText(/[Tt]rùng/);
  await expect(button(page, "Thêm lịch họp")).toBeFocused();
  expect(sent.map(({ key }) => key)).toEqual([sent[0]!.key, sent[0]!.key]);
  const [saved] = await meetings();
  expect(saved).toMatchObject({ title: "Chốt mạch", startAt: "2035-01-10T07:00:00.000Z", link: "https://meet.google.com/abc-defg" });
  expect(await meetings()).toHaveLength(1);

  // Somebody else changes it while the form is open.
  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await items(page, "Chốt mạch").focus();
  await page.keyboard.press("Enter");
  const link = page.getByRole("link", { name: /Mở phòng họp/ });
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("target", "_blank");
  await field("Địa điểm").fill("Thư viện");
  await call(b, "PATCH", `/hub-events/${saved!.id}`, { title: "Chốt mạch nguồn" }, 1);
  await button(page, "Lưu thay đổi").click();
  await expect(dialog(page, "Sửa lịch họp").getByText("đã đổi ở nơi khác", { exact: false })).toBeVisible();
  await expect(field("Địa điểm")).toHaveValue("Thư viện");
  await button(page, "Giữ nội dung của tôi").click();
  await button(page, "Lưu thay đổi").click();
  await expect(items(page, "Chốt mạch nguồn, 14:00–15:00, Thư viện")).toBeVisible();
  await expect(items(page, "Chốt mạch nguồn")).toBeFocused();

  await page.keyboard.press("Enter");
  await button(page, "Xóa lịch họp").click();
  await button(dialog(page, "Xóa lịch họp này?"), "Xóa").click();
  await expect(items(page, "Chốt mạch")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  expect(await meetings()).toEqual([]);
});

test("planned work is dragged to other days at once; a due date and a meeting ask first", async ({ page, browser, baseURL }) => {
  const { a, b, url, task, meeting, work, meetings } = await pair(page, browser, baseURL!);
  const { id } = await task("Vẽ mạch", { ...forMe(b), planned: { start: at(MON, "08:00"), end: at(TUE, "17:00") } });
  const due = await task("Viết báo cáo", { ...forMe(b), due: at(WED, "20:00") });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await meeting();
  await open(page, url(`view=month&day=${MON}`));
  const sent = writes(page), one = async (which: string) => (await work()).tasks.find((other) => other.id === which)!;
  await dragTo(page, items(page, "Việc dự kiến: Vẽ mạch"), await cell(page, "2035-01-16"));
  await expect(toast(page)).toContainText("Hạn không đổi.");
  expect(sent).toMatchObject([{ method: "PATCH", path: `/hub-tasks/${id}`, version: '"1"' }]);
  const moved = await one(id), start = localParts(moved.plannedStartAt!, "Asia/Ho_Chi_Minh"), end = localParts(moved.plannedEndAt!, "Asia/Ho_Chi_Minh");
  expect(start).toEqual(at("2035-01-16", "08:00")); // it was taken up on its first day
  expect(end).toEqual(at("2035-01-17", "17:00"));
  await expect(items(page, "Vẽ mạch, T3, 16/01 – T4, 17/01")).toHaveCount(1);

  const question = dialog(page, "Đổi hạn của task này?");
  await dragTo(page, items(page, "Hạn: Viết báo cáo"), await cell(page, "2035-01-19"));
  await expect(question).toContainText("Từ T4, 10/01/2035 sang T6, 19/01/2035, vẫn lúc 20:00.");
  await button(question, "Hủy").click();
  await expect(question).toHaveCount(0);
  await expect(items(page, "Hạn: Viết báo cáo", WED)).toBeVisible();
  expect(sent).toHaveLength(1);

  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await dragTo(page, items(page, "Hạn: Viết báo cáo"), await cell(page, "2035-01-19"));
  await call(a, "PATCH", `/hub-tasks/${due.id}`, { title: "Viết báo cáo tuần" }, 1);
  await button(question, "Đổi hạn").click();
  await expect(question.getByRole("alert")).toContainText("bấm lần nữa");
  await button(question, "Đổi hạn").click();
  await expect(question).toHaveCount(0);
  await expect(items(page, "Hạn: Viết báo cáo tuần", "2035-01-19")).toBeVisible();
  expect(await one(due.id)).toMatchObject({ title: "Viết báo cáo tuần", dueAt: "2035-01-19T13:00:00.000Z" });

  await open(page, url(`view=week&day=${MON}`));
  await dragTo(page, items(page, "Chốt mạch"), await slot(page, THU, "13:00"));
  const ask = dialog(page, "Dời buổi họp này?");
  await expect(ask).toContainText("Từ T3, 09/01/2035, 09:00–10:00 sang T5, 11/01/2035, 13:00–14:00.");
  await button(ask, "Dời").click();
  await expect(items(page, "Chốt mạch, 13:00–14:00", THU)).toBeVisible();
  await expect(ask).toHaveCount(0);
  expect(await meetings()).toMatchObject([{ startAt: "2035-01-11T06:00:00.000Z", version: 2 }]);

  // The other one is told of both, and the notice about the meeting leads here.
  const other = await b.context.newPage();
  await open(other, "/dashboard");
  await button(other, /^Thông báo/).click();
  await expect(other.getByText("đã đổi hạn của", { exact: false }).first()).toBeVisible();
  await other.getByText("đã sửa lịch họp", { exact: false }).first().click();
  await expect(other).toHaveURL(/tab=calendar/);
  await other.close();
});

test("without a mouse: the task opens beside the calendar, its form changes the planned days, and the focus comes back", async ({ page, browser, baseURL }) => {
  const { b, url, task, work } = await pair(page, browser, baseURL!);
  await task("Vẽ mạch", { ...forMe(b), planned: { start: at(MON, "08:00"), end: at(TUE, "17:00") } });
  await open(page, url(`view=week&day=${MON}`));
  await items(page, "Vẽ mạch").focus();
  await page.keyboard.press("Enter");
  const panel = dialog(page, "Vẽ mạch");
  await expect(panel).toBeVisible();
  await button(panel, "Sửa").click();
  const from = panel.getByRole("textbox", { name: "Dự kiến làm từ", exact: true }), to = panel.getByRole("textbox", { name: "Đến ngày", exact: true });
  await expect(from).toHaveValue("08/01/2035");
  await to.fill("01/01/2035");
  await button(panel, "Lưu thay đổi").click();
  await expect(panel.getByText("Ngày kết thúc phải từ ngày bắt đầu trở đi.")).toBeVisible();
  await to.fill("11/01/2035");
  await button(panel, "Lưu thay đổi").click();
  await expect(items(page, "Vẽ mạch, T2, 08/01 – T5, 11/01")).toHaveCount(1);
  expect((await work()).tasks[0]).toMatchObject({ plannedStartAt: "2035-01-08T01:00:00.000Z", plannedEndAt: "2035-01-11T10:00:00.000Z" });
  await button(panel, "Đóng").click();
  await expect(panel).toHaveCount(0);
  await expect(items(page, "Vẽ mạch")).toBeFocused();
  expect(address(page).get("view")).toBe("week");
});

test("a calendar that does not load says so and can be tried again; a move that is not saved goes back", async ({ page, browser, baseURL }) => {
  const { id, url, task } = await pair(page, browser, baseURL!);
  await task("Vẽ mạch", { planned: days(MON, MON) });
  const calendar = `**/api/v1/hubs/${id}/calendar?**`;
  await page.route(calendar, (route) => route.abort());
  await open(page, url(`view=month&day=${MON}`));
  await expect(page.getByText("Chưa tải được lịch của nhóm")).toBeVisible({ timeout: 15_000 });
  await page.unroute(calendar);
  await button(page, "Thử lại").click();
  await expect(items(page, "Vẽ mạch", MON)).toBeVisible();
  await page.route("**/api/v1/hub-tasks/*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
  await dragTo(page, items(page, "Vẽ mạch"), await cell(page, "2035-01-17"));
  await expect(toast(page)).toContainText("Chưa dời được “Vẽ mạch”");
  await expect(items(page, "Vẽ mạch", MON)).toBeVisible();
});

test("the personal calendar: tasks without a session are dragged in and out, and the task stays", async ({ page, browser, baseURL }) => {
  test.setTimeout(60_000);
  const { a, id, task, meeting, work } = await pair(page, browser, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  const theirs = await task("Vẽ mạch", { ...forMe(a), due: at(WED, "12:00"), estimatedMin: 90 });
  const mine = await call<TaskDTO>(a, "POST", "/tasks", { title: "Ôn Toán", due: at(WED, "23:59") });
  await meeting();
  await open(page, `/calendar?view=week&day=${WED}`);
  await expect(items(page, "Hạn chót")).toHaveCount(0);
  await expect(items(page, "Sự kiện: Chốt mạch, nhóm Đồ án Nhúng")).toBeVisible();
  const list = page.getByRole("region", { name: "Nhiệm vụ trong ngày" }), row = (name: string) => list.getByRole("listitem").filter({ hasText: name });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(row("Vẽ mạch")).toContainText("Đồ án Nhúng · 12:00");

  const sent = writes(page), blocks = () => call<BlockDTO[]>(a, "GET", `/time-blocks?from=${MON}&to=${FRI}`);
  let to = await slot(page, TUE, "14:00");
  await dragTo(page, row("Vẽ mạch"), to);
  await expect(items(page, "Phiên làm việc: Vẽ mạch, nhóm Đồ án Nhúng, 14:00–15:30", TUE)).toBeVisible();
  await expect(toast(page)).toContainText("Đã xếp phiên cho “Vẽ mạch”");
  await expect(row("Vẽ mạch")).toHaveCount(1); // the task stays in its day, and is not copied
  expect(sent).toMatchObject([{ method: "POST", path: "/time-blocks", body: { hubTaskId: theirs.id, ...span(TUE, "14:00", "15:30") } }]);

  // Past the due date it is saved, with a warning. The slot first: it may have to scroll into view.
  to = await slot(page, FRI, "09:00");
  await dragTo(page, items(page, "Phiên làm việc: Vẽ mạch"), to);
  await expect(toast(page).filter({ hasText: "Phiên kết thúc sau hạn của task." })).toBeVisible();
  await expect(items(page, "Phiên làm việc: Vẽ mạch", FRI)).toContainText("Sau hạn của task");
  expect((await work()).tasks[0]).toMatchObject({ dueAt: "2035-01-10T05:00:00.000Z", version: 1 });

  // Out again: only the session goes.
  const tray = (await page.getByRole("region", { name: "Nhiệm vụ trong ngày" }).boundingBox())!;
  await dragTo(page, items(page, "Phiên làm việc: Vẽ mạch"), { x: tray.x + 100, y: tray.y + 200 });
  await expect(toast(page).filter({ hasText: "Đã bỏ phiên của “Vẽ mạch”" })).toContainText("Task vẫn còn.");
  await expect(row("Vẽ mạch")).toBeVisible();
  await expect(items(page, "Phiên làm việc")).toHaveCount(0);
  expect(await blocks()).toEqual([]);
  await toast(page).getByRole("button", { name: "Hoàn tác" }).click();
  await expect(items(page, "Phiên làm việc: Vẽ mạch", FRI)).toBeVisible();
  expect(await blocks()).toMatchObject([{ hubTaskId: theirs.id, startAt: "2035-01-12T02:00:00.000Z" }]);

  // A drop that cannot be saved goes back to the list, and offers the form with that time.
  to = await slot(page, FRI, "09:30");
  await dragTo(page, row("Ôn Toán"), to);
  await expect(toast(page).filter({ hasText: "Chưa xếp được “Ôn Toán”" })).toBeVisible();
  await expect(row("Ôn Toán")).toBeVisible();
  await toast(page).getByRole("button", { name: "Chọn giờ khác" }).click();
  const form = dialog(page, "Xếp phiên");
  await expect(form.getByRole("combobox", { name: "Task" })).toHaveValue("Ôn Toán");
  await expect(form.getByRole("textbox", { name: "Bắt đầu" })).toHaveValue("09:30");
  await form.getByRole("textbox", { name: "Bắt đầu" }).fill("15:00");
  await form.getByRole("textbox", { name: "Kết thúc" }).fill("16:00");
  await button(form, "Lưu phiên").click();
  await expect(items(page, "Phiên làm việc: Ôn Toán, 15:00–16:00", FRI)).toHaveCount(1);
  expect(sent.at(-1)).toMatchObject({ body: { taskId: mine.id } });

  // A day of a month has no hours, so the form asks for them.
  await call(a, "POST", "/tasks", { title: "Đọc chương 4", due: at(WED, "23:59") });
  await open(page, `/calendar?view=month&day=${WED}`);
  await expect(row("Đọc chương 4")).toBeVisible();
  await dragTo(page, row("Đọc chương 4"), await cell(page, THU));
  await expect(form.getByRole("textbox", { name: "Ngày" })).toHaveValue("11/01/2035");
  await button(form, "Hủy").click();

  // What belongs to the hub opens there.
  await list.getByRole("link", { name: /Vẽ mạch/ }).click();
  await expect(page).toHaveURL(new RegExp(`/hubs/${id}\\?task=${theirs.id}`));
  await expect(dialog(page, "Vẽ mạch")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("the button Xếp lịch puts a task of the hub in the calendar, and warns about the due date", async ({ page, browser, baseURL }) => {
    const { a, task } = await pair(page, browser, baseURL!);
    await task("Vẽ mạch", { ...forMe(a), due: at(WED, "12:00") });
    await open(page, `/calendar?view=agenda&day=${WED}`);
    await expect(page.getByText("1 nhiệm vụ chưa xong")).toBeVisible();
    await button(page, "Nhiệm vụ").tap();
    await button(dialog(page, "Nhiệm vụ"), "Tùy chọn cho Vẽ mạch").tap();
    await page.getByRole("menuitem", { name: "Xếp lịch" }).tap();
    const form = dialog(page, "Xếp phiên"), field = (name: string) => form.getByRole("textbox", { name, exact: true });
    await expect(form.getByRole("combobox", { name: "Task" })).toHaveValue("Vẽ mạch");
    await expect(field("Ngày")).toHaveValue("10/01/2035");
    await field("Ngày").fill("10/01/2035");
    await field("Bắt đầu").fill("13:00");
    await field("Kết thúc").fill("14:00");
    await expect(form).toContainText("Phiên kết thúc sau hạn của task (T4, 10/01/2035, 12:00).");
    await field("Kết thúc").fill("12:00");
    await field("Bắt đầu").fill("11:00");
    await expect(form).not.toContainText("sau hạn");
    await button(form, "Lưu phiên").tap();
    await expect(items(page, "Vẽ mạch")).toHaveCount(1);
    expect(await call<UnscheduledDTO>(a, "GET", "/calendar/unscheduled")).toMatchObject({ total: 0 });
  });
});

// One test per size: after some hundred screenshots in one tab Chrome itself crashes.
for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`every screen is readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(400_000);
    const crowd = await people(browser, baseURL!, ["Nguyễn Minh An", "Trần Thảo Vy", "Lê Quốc Huy", "Phạm Gia Linh"]);
    const [a, b, c, d] = crowd as [Person, Person, Person, Person], { id } = await hubOf(crowd, "Đồ án Nhúng K68", { icon: "circuit" });
    const today = localParts(Date.now(), "Asia/Ho_Chi_Minh").date, monday = addDays(today, -((weekdayOf(today) + 6) % 7)), day = (n: number) => addDays(monday, n);
    const sprint = await call<SprintDTO>(a, "POST", `/hubs/${id}/sprints`, { name: "Sprint 2: Đọc cảm biến", startOn: day(-7), endOn: day(6) });
    await call(a, "POST", `/hubs/${id}/sprints`, { name: "Sprint 3: Giao diện", startOn: day(7), endOn: day(20) });
    const add = (title: string, who: Person[], more = {}) => call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title, sprintId: sprint.id, assignees: who.map((one) => ({ userId: one.id })), ...more });
    await add("Đọc cảm biến DHT22", [a], { planned: days(day(0), day(2)), due: at(day(3), "17:00"), estimatedMin: 120 });
    await add("Vẽ sơ đồ mạch nguồn", [b], { planned: days(day(1), day(4)), due: at(day(4), "23:59") });
    await add("Gửi dữ liệu qua MQTT", [c, d], { planned: days(day(2), day(5)) });
    await add("Viết báo cáo giữa kỳ", [], { due: at(day(4), "20:00") });
    const done = await add("Chọn linh kiện", [a], { due: at(day(1), "12:00") });
    await call(a, "POST", `/hub-tasks/${done.id}/move`, { status: "done" });
    await call(a, "POST", `/hubs/${id}/milestones`, { title: "Nộp báo cáo giữa kỳ", dueOn: day(5) });
    for (const [title, n, from, to] of [["Họp đầu tuần", 0, "09:00", "10:00"], ["Chốt phần mạch", 3, "14:00", "15:30"]] as const) await call(a, "POST", `/hubs/${id}/events`, { title, ...span(day(n), from, to), location: "Thư viện", link: "https://meet.google.com/abc" });
    await call(a, "POST", "/tasks", { title: "Ôn chương 3 Toán cao cấp", due: at(day(4), "23:59") });
    await call(a, "POST", "/notifications/read", {});
    await page.context().addCookies(await a.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const wrong: string[] = []; // all of them at once, as one run takes minutes
    const check = (where: string, scope?: string) => looksRight(page, where, scope).catch((error) => wrong.push(`${where}: ${error}`));
    const size = (w: number) => page.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
    const shot = async (name: string) => {
      if (width !== 360 && width !== 1440) return;
      const wide = width === 360 ? 390 : 1440;
      await size(wide);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `docs/screenshots/hub-calendar/${name}-${wide}-${colorScheme}.png` });
      await size(width);
    };
    await size(width);
    for (const [view, name] of [["month", "thang"], ["week", "tuan"], ["day", "ngay"], ["agenda", "sap-toi"]] as const) {
      await open(page, `/hubs/${id}?tab=calendar&view=${view}&day=${view === "day" ? day(3) : day(0)}`);
      // A month on a phone may have no room for it: then it counts in "+2".
      await expect(items(page, view === "day" ? "Chốt phần mạch" : view === "month" ? "Sprint 2" : "Họp đầu tuần").locator("visible=true").first()).toBeVisible();
      await shot(name);
      await check(`${view} ${width}`);
    }
    await button(page, "Thêm lịch họp").click();
    await shot("them-hop");
    await check(`meeting ${width}`, "[role=dialog]");
    await page.keyboard.press("Escape");

    await open(page, `/calendar?day=${day(3)}`);
    if (width === 1024) await button(page, /^Nhiệm vụ/).click(); // there is room beside the calendar, but not of itself
    await expect(page.getByText(width < 1024 ? /nhiệm vụ chưa xong/ : "Đọc cảm biến DHT22").locator("visible=true").first()).toBeVisible();
    await shot("lich-rieng");
    await check(`own calendar ${width}`);
    if (width < 1024) {
      await button(page, "Nhiệm vụ").click();
      await expect(dialog(page, "Nhiệm vụ")).toContainText("Đọc cảm biến DHT22");
      await shot("nhiem-vu");
      await check(`day tasks ${width}`, "[role=dialog]");
    }
    expect(wrong).toEqual([]);
  });
}
