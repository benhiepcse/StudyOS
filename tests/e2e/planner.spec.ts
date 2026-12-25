import { expect, test, type Page } from "@playwright/test";
import type { BlockDTO } from "../../src/modules/calendar/domain";
import { weekDates } from "../../src/modules/calendar/plan";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, everySize, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
const ZONE = "Asia/Ho_Chi_Minh"; // of a new profile
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/settings");
});

const day = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() + n * 86_400_000);
const shown = (iso: string) => iso.split("-").reverse().join("/");
// Next week, so that nothing has started yet.
const [MON, TUE, WED, THU] = weekDates(day(7), 1) as [string, string, string, string];
const WEEK = `/week?day=${MON}`;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const column = (page: Page, date: string) => page.locator(`[data-day="${date}"]`);
const item = (page: Page, date: string, title: string) => column(page, date).locator("[data-block]").filter({ hasText: title });
const toast = (page: Page) => page.locator(".toast");
const form = (page: Page, name = "Sửa phiên") => page.getByRole("dialog", { name });
const field = (page: Page, name: string) => page.getByRole("dialog").getByRole("textbox", { name, exact: true });
const make = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const transition = (page: Page, { id, version }: TaskDTO, to: string) => call<TaskDTO>(page, "POST", `/tasks/${id}/transition`, { to }, version);
const at = (date: string, time: string) => ({ date, time });
const block = (page: Page, { id }: { id: string }, date: string, start: string, end: string, endDate = date) =>
  call<BlockDTO>(page, "POST", "/time-blocks", { taskId: id, start: at(date, start), end: at(endDate, end) });
const get = (page: Page, { id }: { id: string }) => call<BlockDTO>(page, "GET", `/time-blocks/${id}`);
const instant = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`).toISOString();

test("dragging a session from Tuesday to Wednesday moves it, and the deadline stays", async ({ page }) => {
  const task = await make(page, "Ôn chương 3", { due: at(THU, "17:00") });
  const made = await block(page, task, TUE, "09:00", "10:30");
  await open(page, WEEK);
  await expect(item(page, TUE, "Ôn chương 3")).toContainText("09:00–10:30");
  const sent = writes(page);
  await item(page, TUE, "Ôn chương 3").dragTo(column(page, WED));
  await expect(item(page, WED, "Ôn chương 3")).toContainText("09:00–10:30");
  await expect(item(page, TUE, "Ôn chương 3")).toHaveCount(0);
  await expect(toast(page)).toContainText("Thứ Tư");
  expect(sent).toMatchObject([{ method: "PATCH", path: `/time-blocks/${made.id}`, body: { start: at(WED, "09:00"), end: at(WED, "10:30") }, version: '"1"' }]);
  expect(await get(page, made)).toMatchObject({ startAt: instant(WED, "09:00"), endAt: instant(WED, "10:30") });
  expect(await call(page, "GET", `/tasks/${task.id}`)).toEqual(task);
  await page.reload();
  await expect(item(page, WED, "Ôn chương 3")).toBeVisible();
});

test("the keyboard moves a session through the form, and the focus goes with it", async ({ page }) => {
  const task = await make(page, "Ôn chương 3", { due: at(THU, "17:00") });
  await block(page, task, TUE, "09:00", "10:30");
  await open(page, WEEK);
  await item(page, TUE, "Ôn chương 3").focus();
  await page.keyboard.press("Enter");
  await expect(form(page)).toBeVisible();
  await expect(field(page, "Bắt đầu")).toHaveValue("09:00");
  await field(page, "Ngày").focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.type(shown(WED));
  await page.keyboard.press("Enter");
  await expect(form(page)).toHaveCount(0);
  await expect(item(page, WED, "Ôn chương 3")).toBeFocused();
  expect((await call<TaskDTO>(page, "GET", `/tasks/${task.id}`)).dueAt).toBe(task.dueAt);
});

test("a move that fails puts the session back and says why; a locked one cannot be dragged", async ({ page }) => {
  const task = await make(page, "Viết luận"), other = await make(page, "Tập nói");
  const made = await block(page, task, TUE, "09:00", "10:00");
  const fixed = await block(page, other, WED, "09:30", "10:30");
  await call(page, "PATCH", `/time-blocks/${fixed.id}`, { locked: true }, fixed.version);
  await open(page, WEEK);
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/time-blocks/*", async (route) => { await held; await route.continue(); });
  await item(page, TUE, "Viết luận").dragTo(column(page, WED));
  await expect(item(page, WED, "Viết luận")).toBeVisible(); // at once, before the answer
  release();
  await expect(toast(page)).toContainText("Chưa dời được “Viết luận”");
  await expect(toast(page)).toContainText("Giờ này đã có phiên khác.");
  await expect(item(page, TUE, "Viết luận")).toBeVisible();
  await expect(item(page, WED, "Viết luận")).toHaveCount(0);
  await page.unroute("**/api/v1/time-blocks/*");

  await page.route("**/api/v1/time-blocks/*", (route) => route.abort());
  await item(page, TUE, "Viết luận").dragTo(column(page, THU));
  await expect(toast(page).filter({ hasText: "Không kết nối được" })).toBeVisible();
  await expect(item(page, TUE, "Viết luận")).toBeVisible();
  await page.unroute("**/api/v1/time-blocks/*");
  expect((await get(page, made)).version).toBe(1);

  await expect(item(page, WED, "Tập nói")).toContainText("Đã khóa");
  await expect(item(page, WED, "Tập nói")).toHaveAttribute("draggable", "false");
});

test("a new session: missing parts are named, the task is found by typing, and it can end after midnight and be locked", async ({ page }) => {
  const task = await make(page, "Đọc tài liệu");
  await make(page, "Làm bài tập");
  await open(page, WEEK);
  await expect(page.getByText("Tuần này chưa có phiên nào.")).toBeVisible();
  await button(page, `Xếp phiên vào Thứ Ba, ${shown(TUE).slice(0, 5)}`).click();
  await expect(field(page, "Ngày")).toHaveValue(shown(TUE));
  const sent = writes(page);
  await button(page, "Lưu phiên").click();
  const picker = page.getByRole("dialog").getByRole("combobox", { name: "Task" });
  await expect(picker).toHaveAccessibleDescription("Chọn task.");
  await expect(field(page, "Bắt đầu")).toHaveAccessibleDescription("Chọn giờ bắt đầu.");
  expect(sent).toEqual([]);
  await picker.fill("doc tai");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await field(page, "Bắt đầu").fill("23:00");
  await field(page, "Kết thúc").fill("1:00");
  await expect(form(page, "Xếp phiên").getByText("Phiên kết thúc vào ngày hôm sau.")).toBeVisible();
  await page.getByRole("switch", { name: "Khóa giờ" }).click();
  await button(page, "Lưu phiên").click();
  await expect(form(page, "Xếp phiên")).toHaveCount(0);
  expect(sent.map(({ method, body }) => [method, body])).toEqual([
    ["POST", { taskId: task.id, start: at(TUE, "23:00"), end: at(WED, "01:00") }], ["PATCH", { locked: true }]]);

  // On both days, an hour each, and two hours in the week.
  await expect(item(page, TUE, "Đọc tài liệu")).toContainText("Sang T4");
  await expect(item(page, WED, "Đọc tài liệu")).toContainText("Từ T3");
  await expect(item(page, TUE, "Đọc tài liệu")).toContainText("Đã khóa");
  for (const date of [TUE, WED]) await expect(column(page, date).getByText("1 giờ", { exact: true })).toBeVisible();
  await expect(page.getByText("Tổng 2 giờ", { exact: true })).toBeVisible();
});

test("the lock is a request of its own, and what was typed can be saved after it", async ({ page }) => {
  const made = await block(page, await make(page, "Ôn tập"), TUE, "09:00", "10:00");
  await open(page, WEEK);
  await item(page, TUE, "Ôn tập").click();
  const sent = writes(page), lock = page.getByRole("switch", { name: "Khóa giờ" });
  await field(page, "Kết thúc").fill("11:00");
  await lock.click();
  await expect(lock).toBeChecked();
  await expect(field(page, "Kết thúc")).toBeDisabled();
  await expect(field(page, "Kết thúc")).toHaveValue("11:00");
  await expect(lock).toBeEnabled();
  await lock.click();
  await expect(field(page, "Kết thúc")).toBeEnabled();
  await button(page, "Lưu phiên").click();
  await expect(form(page)).toHaveCount(0);
  await expect(item(page, TUE, "Ôn tập")).toContainText("09:00–11:00");
  expect(sent.map(({ body, version }) => [body, version])).toEqual([
    [{ locked: true }, '"1"'], [{ locked: false }, '"2"'], [{ start: at(TUE, "09:00"), end: at(TUE, "11:00") }, '"3"']]);
  expect(new Set(sent.map(({ key }) => key)).size).toBe(3);
  expect(await get(page, made)).toMatchObject({ version: 4, locked: false });
});

test("every state shows in words: past the deadline, on top of an event, without a place", async ({ page }) => {
  const late = await make(page, "Nộp bài", { due: at(MON, "12:00") }), clash = await make(page, "Luyện đề");
  await block(page, late, TUE, "08:00", "09:00");
  await block(page, clash, TUE, "14:00", "15:00");
  await call(page, "POST", "/events", { title: "Họp nhóm", kind: "meeting", start: at(TUE, "14:30"), end: at(TUE, "16:00") });
  // Finished, its time is taken by another session, and opened again.
  const gone = await make(page, "Vẽ sơ đồ"), taken = await make(page, "Đọc thêm");
  const made = await block(page, gone, WED, "09:00", "10:00");
  await transition(page, gone, "completed");
  await block(page, taken, WED, "09:00", "10:00");
  await open(page, "/tasks?status=completed");
  await page.getByRole("checkbox", { name: "Xong: Vẽ sơ đồ" }).click();
  await expect(toast(page)).toContainText("1 phiên học chưa có chỗ");

  await open(page, WEEK);
  await expect(item(page, TUE, "Nộp bài")).toContainText("Sau hạn của task");
  await expect(item(page, TUE, "Luyện đề")).toContainText("Trùng lịch");
  await expect(item(page, WED, "Vẽ sơ đồ")).toContainText("Phiên này chưa có chỗ, chọn giờ khác");
  await expect(column(page, WED).getByText("1 giờ", { exact: true })).toBeVisible();
  await expect(page.getByText("Tổng 3 giờ", { exact: true })).toBeVisible();

  // The same time is refused while it is taken, and works once it is free, without any other change.
  await item(page, WED, "Vẽ sơ đồ").click();
  await button(page, "Lưu phiên").click();
  await expect(form(page).getByRole("alert").filter({ hasText: "Giờ này đã có phiên khác" })).toBeVisible();
  const { id, version } = (await call<BlockDTO[]>(page, "GET", `/time-blocks?from=${WED}&to=${WED}`)).find(({ taskId }) => taskId === taken.id)!;
  await call(page, "DELETE", `/time-blocks/${id}`, undefined, version);
  await button(page, "Lưu phiên").click();
  await expect(form(page)).toHaveCount(0);
  await expect(item(page, WED, "Vẽ sơ đồ")).not.toContainText("chưa có chỗ");
  expect(await get(page, made)).toMatchObject({ displaced: false, startAt: instant(WED, "09:00") });
});

test("changed on another device: the plan follows, the open form keeps what was typed, and a 409 lets the person choose", async ({ page }) => {
  const made = await block(page, await make(page, "Ôn tập"), TUE, "09:00", "10:00");
  await open(page, WEEK);
  await item(page, TUE, "Ôn tập").click();
  await field(page, "Kết thúc").fill("11:30");
  await call(page, "PATCH", `/time-blocks/${made.id}`, { start: at(TUE, "08:00"), end: at(TUE, "09:30") }, 1);
  await expect(item(page, TUE, "Ôn tập")).toContainText("08:00–09:30", { timeout: 5000 });
  await expect(field(page, "Kết thúc")).toHaveValue("11:30");
  await expect(field(page, "Bắt đầu")).toHaveValue("09:00");
  await button(page, "Lưu phiên").click();
  await expect(form(page).getByRole("alert").filter({ hasText: "Dữ liệu đã đổi ở nơi khác" })).toBeVisible();
  await expect(field(page, "Kết thúc")).toHaveValue("11:30");
  await button(page, "Giữ nội dung của tôi").click();
  await button(page, "Lưu phiên").click();
  await expect(form(page)).toHaveCount(0);
  await expect(item(page, TUE, "Ôn tập")).toContainText("–11:30");
});

test("a lost answer and a second press make one session, and deleting asks first", async ({ page }) => {
  await make(page, "Ôn tập");
  await open(page, WEEK);
  await button(page, "Xếp phiên").click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Task" }).click();
  await page.getByRole("option", { name: "Ôn tập" }).click();
  await field(page, "Bắt đầu").fill("9");
  await field(page, "Kết thúc").fill("10");
  const sent = writes(page);
  await page.route("**/api/v1/time-blocks", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await button(page, "Lưu phiên").click();
  await expect(form(page, "Xếp phiên").getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await button(page, "Lưu phiên").click();
  await expect(form(page, "Xếp phiên")).toHaveCount(0);
  await expect(page.locator("[data-block]")).toHaveCount(1);
  expect(sent[1]!.key).toBe(sent[0]!.key);

  await page.locator("[data-block]").click();
  await button(page, "Xóa phiên").click();
  const ask = page.getByRole("dialog", { name: "Xóa phiên này?" });
  await expect(ask).toContainText("Task vẫn còn.");
  await ask.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Phiên làm việc trong tuần" })).toBeFocused();
});

test("weeks: back, forward and to this one, starting on the day of the profile", async ({ page }) => {
  await open(page, "/week");
  const days = () => page.locator("[data-day]").evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.day));
  expect(await days()).toEqual(weekDates(day(0), 1));
  await expect(button(page, "Tuần này")).toHaveCount(0);
  await button(page, "Tuần sau").click();
  await expect.poll(days).toEqual(weekDates(day(7), 1));
  await page.reload();
  expect(await days()).toEqual(weekDates(day(7), 1));
  await button(page, "Tuần này").click();
  await expect.poll(days).toEqual(weekDates(day(0), 1));
  const { version } = await call<{ version: number }>(page, "GET", "/me");
  await call(page, "PATCH", "/me", { weekStart: 0 }, version);
  await open(page, "/week");
  expect(await days()).toEqual(weekDates(day(0), 0));
});

// Together these are on another date than Vietnam at any hour.
for (const timezoneId of ["America/Los_Angeles", "Pacific/Pago_Pago", "Pacific/Kiritimati"]) {
  test.describe(`a device in ${timezoneId}`, () => {
    test.use({ timezoneId });
    test("Today is the day of the profile: what is overdue, what is due and the sessions", async ({ page }) => {
      const today = day(0);
      const task = await make(page, "Hạn hôm nay", { due: at(today, "23:59") });
      await make(page, "Hạn hôm qua", { due: at(day(-1), "17:00") });
      await make(page, "Hạn ngày mai", { due: at(day(1), "00:00") });
      await make(page, "Không có hạn");
      await block(page, task, today, "00:00", "00:45");
      await block(page, task, day(-1), "22:00", "23:00");
      await block(page, task, today, "23:00", "01:00", day(1));
      await open(page, "/today");
      await expect(page.getByText(shown(today), { exact: false }).first()).toBeVisible();
      const due = page.getByRole("region", { name: "Đến hạn hôm nay" }), overdue = page.getByRole("region", { name: "Quá hạn" });
      await expect(due.locator("[data-row]")).toHaveCount(1);
      await expect(due).toContainText("Hạn hôm nay");
      await expect(overdue.locator("[data-row]")).toHaveCount(1);
      await expect(overdue).toContainText("Hạn hôm qua");
      const sessions = page.getByRole("region", { name: "Dòng thời gian" });
      await expect(sessions.locator("[data-block]")).toHaveCount(2);
      await expect(sessions).toContainText("Phiên làm việc: 1 giờ 45");
      await open(page, "/week");
      await expect(column(page, today).getByRole("heading")).toContainText("Hôm nay");
    });
  });
}

test("Today shows sessions among classes and events by the clock, with a line at the present", async ({ page }) => {
  const task = await make(page, "Làm bài");
  await block(page, task, day(0), "00:01", "00:02");
  await call(page, "POST", "/events", { title: "Khám răng", kind: "other", start: at(day(0), "23:57"), end: at(day(0), "23:58") });
  await open(page, "/today");
  const line = page.getByRole("region", { name: "Dòng thời gian" }).getByRole("listitem");
  await expect(line).toHaveText([/Làm bài/, /^Bây giờ/, /Khám răng/]);
});

test("on Today a finished task leaves with its coming session, undo brings both back, and a session can be added", async ({ page }) => {
  const task = await make(page, "Nộp báo cáo", { due: at(day(0), "23:59") });
  await open(page, "/today");
  await expect(page.getByText("Hôm nay chưa có gì trên lịch")).toBeVisible();
  await button(page, "Xếp phiên").click();
  await expect(field(page, "Ngày")).toHaveValue(shown(day(0)));
  await page.getByRole("dialog").getByRole("combobox", { name: "Task" }).click();
  await page.getByRole("option", { name: "Nộp báo cáo" }).click();
  await field(page, "Bắt đầu").fill("23:58");
  await field(page, "Kết thúc").fill("23:59");
  await button(page, "Lưu phiên").click();
  await expect(page.locator("[data-block]")).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Xong: Nộp báo cáo" }).click();
  await expect(page.getByText("Không có việc nào đến hạn hôm nay.")).toBeVisible();
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Hoàn tác" }).click();
  await expect(page.locator("[data-block]")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Đến hạn hôm nay" }).locator("[data-row]")).toHaveCount(1);
  expect((await call<TaskDTO>(page, "GET", `/tasks/${task.id}`)).status).toBe("todo");
});

test("loading, and an error with a way to try again, on both screens", async ({ page }) => {
  await block(page, await make(page, "Ôn tập", { due: at(day(0), "23:59") }), day(0), "00:00", "00:30");
  for (const path of ["/today", "/week"]) {
    let release = () => {};
    const held = new Promise<void>((done) => { release = done; });
    await page.route("**/api/v1/time-blocks?**", async (route) => { await held; await route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "x" } } }); });
    await open(page, path);
    await expect(page.getByRole("status", { name: "Đang tải phiên" })).toBeVisible();
    release();
    await expect(page.getByText("Chưa tải được phiên")).toBeVisible({ timeout: 20_000 });
    await page.unroute("**/api/v1/time-blocks?**");
    await button(page, "Thử lại").click();
    await expect(page.locator("[data-block]").first()).toBeVisible();
  }
});

test("on a phone Today, the calendar and Task have a tab, and the week is a list by day that can be used by touch", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await block(page, await make(page, "Ôn tập"), TUE, "09:00", "10:00");
  await open(page, WEEK);
  await expect(page.locator(".tab-bar .tab-bar__item")).toHaveText(["Hôm nay", "Lịch", "Task", "Hub", "Thêm"]);
  const [tuesday, wednesday] = [(await column(page, TUE).boundingBox())!, (await column(page, WED).boundingBox())!];
  expect(wednesday.x).toBe(tuesday.x);
  expect(wednesday.y).toBeGreaterThanOrEqual(tuesday.y + tuesday.height);
  await expect(column(page, TUE).getByRole("heading")).toContainText("Thứ Ba");
  await item(page, TUE, "Ôn tập").click();
  await expect(form(page)).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`Today, Week and the form are readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(400_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const today = day(0), task = await make(page, "Nộp báo cáo thí nghiệm có một cái tên khá dài để xem nó xuống dòng ra sao", { due: at(today, "23:59") });
    await make(page, "Trả sách", { due: at(day(-1), "17:00") });
    const locked = await block(page, task, today, "08:00", "09:30");
    await call(page, "PATCH", `/time-blocks/${locked.id}`, { locked: true }, 1);
    await call(page, "POST", "/events", { title: "Họp nhóm", kind: "meeting", start: at(today, "14:30"), end: at(today, "16:00") });
    await block(page, task, today, "14:00", "15:00");
    await block(page, task, today, "23:00", "01:00", day(1));
    const gone = await make(page, "Vẽ sơ đồ"), other = await make(page, "Đọc thêm");
    await block(page, gone, day(1), "09:00", "10:00");
    const done = await transition(page, gone, "completed");
    await block(page, other, day(1), "09:00", "10:00");
    await transition(page, done, "todo");
    await everySize(page, "/today", () => expect(page.locator("[data-block]").first()).toBeVisible());
    for (const path of ["/week", `/week?day=${day(1)}`]) await everySize(page, path, () => expect(page.locator("[data-block]").first()).toBeVisible());
    await page.setViewportSize({ width: 1024, height: 900 });
    for (const path of ["/today", "/week"]) {
      await open(page, path);
      await expect(page.locator("[data-block]").first()).toBeVisible();
      await looksRight(page, `${path} 1024 px`);
    }
    for (const size of [360, 1440]) {
      // High enough for the whole form: a field that is half scrolled away cannot be measured.
      await page.setViewportSize({ width: size, height: 1200 });
      await open(page, `/week?day=${day(1)}`);
      await page.locator("[data-block]").filter({ hasText: "chưa có chỗ" }).click();
      await looksRight(page, `form ${size} px`, "[role=dialog]");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await button(page, "Xếp phiên").click();
      await button(page, "Lưu phiên").click();
      await looksRight(page, `new form ${size} px`, "[role=dialog]");
    }
  });
}
