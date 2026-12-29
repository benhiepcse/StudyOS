import { expect, test, type Page } from "@playwright/test";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, everySize, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
const ZONE = "Asia/Ho_Chi_Minh"; // of a new profile
const PASSWORD = "mat-khau-dung-1";
// Neither the time zone nor the language of the browser may show in the dates.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/tasks?status=inbox");
});

/** The day `n` days from now, "2026-12-28". */
const day = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() + n * 86_400_000);
const shown = (iso: string) => iso.split("-").reverse().join("/");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const row = (page: Page, title: string) => page.locator("[data-row]").filter({ hasText: title });
const tick = (page: Page, title: string) => page.getByRole("checkbox", { name: `Xong: ${title}`, exact: true });
const toast = (page: Page) => page.locator(".toast");
const make = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const move = (page: Page, task: TaskDTO, to: string) => call<TaskDTO>(page, "POST", `/tasks/${task.id}/transition`, { to }, task.version);
const get = (page: Page, id: string) => call<TaskDTO>(page, "GET", `/tasks/${id}`);
const subject = (page: Page, name = "Toán cao cấp") => call<{ id: string }>(page, "POST", "/subjects", { name, color: "courses", newSemester: { name: "Học kỳ 1" } });
async function choose(page: Page, field: string, option: string) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("quick add needs a name only: Enter saves it, and it is there after a reload", async ({ page }) => {
  await expect(page.getByText("Không có task nào khớp")).toBeVisible();
  const sent = writes(page);
  await button(page, "Thêm nhanh").click();
  const field = page.getByRole("dialog", { name: "Thêm nhanh" }).getByLabel("Tên task");
  await expect(field).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription("Nhập tên task.");
  expect(sent).toEqual([]);
  await page.keyboard.type("Hỏi thầy về đề tài");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toast(page)).toContainText("Xem ở trang Task");
  await expect(row(page, "Hỏi thầy về đề tài")).toBeVisible();
  await expect(button(page, "Thêm nhanh")).toBeFocused();
  await page.reload();
  await expect(row(page, "Hỏi thầy về đề tài")).toBeVisible();
  expect(sent).toMatchObject([{ method: "POST", path: "/tasks", body: { title: "Hỏi thầy về đề tài" } }]);
});

test("on a phone the add button is beside the tab bar, on every screen, and a lost answer makes no second task", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of ["/today", "/subjects", "/tasks", "/notes", "/tasks?status=inbox"]) {
    await open(page, path);
    await expect(page.locator(".top-bar").getByRole("button", { name: "Thêm nhanh" })).toBeVisible();
    await expect(button(page, "Thêm nhanh")).toHaveCount(1);
  }
  const sent = writes(page);
  await button(page, "Thêm nhanh").click();
  await page.getByLabel("Tên task", { exact: true }).fill("Mua vở");
  await page.route("**/api/v1/tasks", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await expect(page.getByLabel("Tên task", { exact: true })).toHaveValue("Mua vở");
  await page.getByLabel("Tên task", { exact: true }).press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row(page, "Mua vở")).toHaveCount(1);
  expect(sent[1]!.key).toBe(sent[0]!.key);
});

test("a task is sorted once it has a subject or a due date, and a date without a time means 23:59", async ({ page }) => {
  await make(page, "Đọc chương 2");
  await page.reload();
  await row(page, "Đọc chương 2").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đọc chương 2");
  const sent = writes(page);
  await page.getByRole("textbox", { name: "Hạn" }).fill(shown(day(3)));
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Giờ" })).toHaveValue("23:59");
  expect(sent.map(({ body }) => body)).toEqual([{ due: { date: day(3) } }]);
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Không có gì thay đổi.")).toBeVisible();
  expect(sent).toHaveLength(1);
  await open(page, "/inbox"); // the old address
  await expect(page).toHaveURL("/tasks?status=inbox");
  await expect(page.getByText("Không có task nào khớp")).toBeVisible();
});

test("a new task with everything keeps the day and time of the profile's zone", async ({ page }) => {
  const { id } = await subject(page);
  await open(page, "/tasks");
  await button(page, "Thêm task").first().click();
  const sheet = page.getByRole("dialog", { name: "Thêm task" });
  await sheet.getByLabel("Tên task").fill("Làm bài tập đạo hàm");
  await sheet.getByRole("button", { name: /^Làm một lần/ }).click();
  await sheet.getByRole("textbox", { name: "Hạn" }).fill(shown(day(2)));
  await sheet.getByRole("textbox", { name: "Giờ" }).fill("7:30");
  await button(page, "Tiếp").click();
  await expect(sheet).toContainText("Làm một lần, hạn 07:30");
  await choose(page, "Môn học", "Toán cao cấp");
  await sheet.getByRole("radio", { name: "Cao" }).click();
  await sheet.getByLabel("Ước lượng (phút)").fill("90");
  await sheet.getByLabel("Mô tả").fill("Bài 1 đến 10");
  const sent = writes(page);
  await button(page, "Lưu task").click();
  await expect(sheet).toHaveCount(0);
  await expect(row(page, "Làm bài tập đạo hàm")).toContainText("07:30");
  await expect(row(page, "Làm bài tập đạo hàm")).toContainText("Toán cao cấp");
  await expect(row(page, "Làm bài tập đạo hàm")).toContainText("Ưu tiên cao");
  expect(sent[0]!.body).toMatchObject({ subjectId: id, due: { date: day(2), time: "07:30" }, priority: "high", estimatedMin: 90 });
  const { items } = await call<{ items: TaskDTO[] }>(page, "GET", "/tasks");
  expect(items[0]!.dueAt).toBe(new Date(`${day(2)}T07:30:00+07:00`).toISOString());
});

test("ticking a task takes it off the list, keeps the keyboard in it, and undo brings it back", async ({ page }) => {
  const [first, second] = [await make(page, "Việc một"), await make(page, "Việc hai")];
  await page.reload();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  const titles = await page.locator("[data-row] a > span:first-child").allTextContents();
  await tick(page, titles[0]!).focus();
  await page.keyboard.press("Space");
  await expect(row(page, titles[0]!)).toHaveCount(0);
  await expect(tick(page, titles[1]!)).toBeFocused();
  await expect(toast(page)).toContainText(`Đã xong “${titles[0]}”`);
  await toast(page).getByRole("button", { name: "Hoàn tác" }).click();
  await expect(row(page, titles[0]!)).toBeVisible();
  await expect(toast(page).filter({ hasText: "Task trở lại “Cần làm”" })).toBeVisible();
  for (const { id } of [first, second]) expect((await get(page, id)).status).toBe("todo");
});

test("undo of a finished task that was blocked makes it blocked again, with a second transition", async ({ page }) => {
  const task = await make(page, "Chờ số liệu");
  await move(page, task, "blocked");
  await page.reload();
  await expect(row(page, "Chờ số liệu")).toContainText("Bị chặn");
  const sent = writes(page);
  await tick(page, "Chờ số liệu").click();
  await toast(page).getByRole("button", { name: "Hoàn tác" }).click();
  await expect(toast(page).filter({ hasText: "Task trở lại “Bị chặn”" })).toBeVisible();
  await expect(row(page, "Chờ số liệu")).toContainText("Bị chặn");
  expect(sent.map(({ body, version }) => [body, version])).toEqual([[{ to: "completed" }, '"2"'], [{ to: "todo" }, '"3"'], [{ to: "blocked" }, '"4"']]);
  expect(new Set(sent.map(({ key }) => key)).size).toBe(3);
  expect((await get(page, task.id)).status).toBe("blocked");
});

test("the menu of a row changes the status, and an overdue task says so in words", async ({ page }) => {
  await make(page, "Nộp báo cáo", { due: { date: day(-1), time: "17:00" } });
  await make(page, "Viết đoạn văn", { due: { date: day(1) } });
  await open(page, "/tasks");
  await expect(row(page, "Nộp báo cáo")).toContainText("Quá hạn");
  await expect(row(page, "Nộp báo cáo")).toContainText("Hôm qua, 17:00");
  await expect(row(page, "Viết đoạn văn")).not.toContainText("Quá hạn");
  await button(page, "Tùy chọn cho Viết đoạn văn").click();
  await page.getByRole("menuitem", { name: "Đang làm" }).click();
  await expect(row(page, "Viết đoạn văn")).toContainText("Đang làm");
  await choose(page, "Trạng thái", "Quá hạn");
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(row(page, "Nộp báo cáo")).toBeVisible();
});

test("filters and the search are in the address, so Back from a task leads to the same list", async ({ page }) => {
  const { id } = await subject(page);
  await make(page, "Ôn chương 1", { subjectId: id });
  await make(page, "Ôn từ vựng");
  await move(page, await make(page, "Ôn ngữ pháp"), "completed");
  await open(page, "/tasks");
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await page.getByLabel("Tìm theo tên task").fill("Ôn");
  await choose(page, "Môn học", "Toán cao cấp");
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp(`subject=${id}`));
  await expect(page).toHaveURL(/q=/);
  await row(page, "Ôn chương 1").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ôn chương 1");
  await page.goBack();
  await expect(page.getByLabel("Tìm theo tên task")).toHaveValue("Ôn");
  await expect(page.locator("[data-row]")).toHaveCount(1);
  await page.getByLabel("Tìm theo tên task").fill("không có");
  await expect(page.getByText("Không có task nào khớp")).toBeVisible();
  await button(page, "Bỏ bộ lọc").click();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  await expect(page.getByLabel("Tìm theo tên task")).toHaveValue("");
  await expect(page).toHaveURL(/\/tasks$/);
  await choose(page, "Trạng thái", "Đã xong");
  await expect(row(page, "Ôn ngữ pháp")).toBeVisible();
  await expect(tick(page, "Ôn ngữ pháp")).toBeChecked();
});

test("a long list comes page by page inside its panel, each task once", async ({ page }) => {
  test.slow();
  for (let i = 0; i < 60; i += 10) await Promise.all(Array.from({ length: 10 }, (_, n) => make(page, `Việc số ${i + n + 1}`, { due: { date: day(1 + ((i + n) % 9)) } })));
  await open(page, "/tasks");
  const rows = page.locator("[data-row]");
  await expect(rows.first()).toBeVisible();
  const first = await rows.count();
  expect(first).toBeLessThan(60);
  await button(page, "Tải thêm").click();
  await expect(rows).toHaveCount(60);
  await expect(button(page, "Tải thêm")).toHaveCount(0);
  expect(new Set(await rows.locator("a").evaluateAll((all) => all.map((a) => a.getAttribute("href")))).size).toBe(60);
  // Only the panel scrolls.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
});

test("a task changed elsewhere: the newest data comes, what was typed stays, and the person chooses", async ({ page }) => {
  const task = await make(page, "Viết luận", { estimatedMin: 60 });
  await open(page, `/tasks/${task.id}`);
  await page.getByLabel("Tên task").fill("Viết luận văn");
  await call(page, "PATCH", `/tasks/${task.id}`, { priority: "high", title: "Viết tiểu luận" }, task.version);
  await button(page, "Lưu thay đổi").click();
  const box = page.getByRole("alert").filter({ hasText: "Dữ liệu đã đổi ở nơi khác" });
  await expect(box).toBeVisible();
  await expect(page.getByLabel("Tên task")).toHaveValue("Viết luận văn");
  await expect(page.getByRole("radio", { name: "Cao" })).toBeChecked();
  await button(page, "Giữ nội dung của tôi").click();
  await expect(box).toHaveCount(0);
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  expect(await get(page, task.id)).toMatchObject({ title: "Viết luận văn", priority: "high" });

  await page.getByLabel("Tên task").fill("Bản nháp");
  await call(page, "PATCH", `/tasks/${task.id}`, { title: "Luận cuối kỳ" }, 3);
  await button(page, "Lưu thay đổi").click();
  await button(page, "Dùng bản mới").click();
  await expect(page.getByLabel("Tên task")).toHaveValue("Luận cuối kỳ");
});

test("leaving a task with unsaved text asks first", async ({ page }) => {
  const task = await make(page, "Viết luận");
  await open(page, `/tasks/${task.id}`);
  const field = page.getByLabel("Tên task");
  await field.fill("Viết luận văn");
  const answers = [false, true], asked: string[] = [];
  page.on("dialog", (dialog) => { asked.push(dialog.type()); return answers.shift() ? dialog.accept() : dialog.dismiss(); });
  const menu = page.getByRole("link", { name: "Học tập" }).locator("visible=true").first();
  await menu.click();
  await expect(field).toHaveValue("Viết luận văn");
  await menu.click();
  await expect(page).toHaveURL("/subjects");
  expect(asked).toEqual(["confirm", "confirm"]);
});

test("after a delete whose answer was lost, another task can still be deleted", async ({ page }) => {
  await make(page, "Việc một");
  await make(page, "Việc hai");
  await page.reload();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  const remove = async (title: string) => {
    await button(page, `Tùy chọn cho ${title}`).click();
    await page.getByRole("menuitem", { name: "Xóa task" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  };
  await page.route("**/api/v1/tasks/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await route.fetch(); // the server does it, and remembers the key
    await route.abort();
    await page.unroute("**/api/v1/tasks/*");
  });
  await remove("Việc một");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(/^Không kết nối được/);
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await remove("Việc hai");
  await expect(row(page, "Việc hai")).toHaveCount(0);
});

test("the next checklist item can be typed while the first is being saved", async ({ page }) => {
  const task = await make(page, "Viết luận");
  await open(page, `/tasks/${task.id}`);
  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  await page.route("**/checklist", async (route) => { await held; await route.continue(); });
  const field = page.getByLabel("Mục mới");
  await field.fill("Tìm tài liệu");
  await page.keyboard.press("Enter");
  await field.fill("Lập dàn ý");
  answer();
  await expect(page.getByRole("checkbox", { name: "Tìm tài liệu" })).toBeVisible();
  await expect(field).toHaveValue("Lập dàn ý");
});

test("newer data that arrives while someone types does not touch what is typed", async ({ page }) => {
  const task = await make(page, "Viết luận");
  await open(page, `/tasks/${task.id}`);
  const title = page.getByLabel("Tên task");
  await title.fill("Đang gõ dở");
  await call(page, "PATCH", `/tasks/${task.id}`, { title: "Tên từ máy khác", priority: "high" }, task.version);
  await page.clock.install();
  await page.clock.fastForward(60_000); // the data in the page is old by now
  const again = page.waitForResponse((r) => r.request().method() === "GET" && r.url().endsWith(`/tasks/${task.id}`));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await again;
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tên từ máy khác");
  await expect(title).toHaveValue("Đang gõ dở");
  await expect(page.getByRole("radio", { name: "Vừa" })).toBeChecked();
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("alert").filter({ hasText: "Dữ liệu đã đổi ở nơi khác" })).toBeVisible();
  await expect(title).toHaveValue("Đang gõ dở");
  await expect(page.getByRole("radio", { name: "Cao" })).toBeChecked();
});

test("a new task asks step by step, and what was answered is still there on the way back", async ({ page }) => {
  await open(page, "/tasks");
  await button(page, "Thêm task").first().click();
  const sheet = page.getByRole("dialog", { name: "Thêm task" }), pick = (name: RegExp) => sheet.getByRole("button", { name }).click();
  await pick(/^Mỗi ngày/);
  await expect(sheet.getByLabel("Tên task")).toHaveAccessibleDescription("Nhập tên task.");
  await expect(sheet.getByLabel("Tên task")).toBeFocused();
  await page.keyboard.type("Tập tiếng Anh");
  await pick(/^Cố định trong tuần/);
  await expect(sheet.getByRole("heading", { name: "Học vào những thứ nào?" })).toBeFocused();
  const days = sheet.getByRole("group", { name: "Các thứ trong tuần" }).locator("[aria-pressed=true]");
  await days.click();
  await button(page, "Tiếp").click();
  await expect(sheet.getByRole("alert")).toHaveText("Chọn ít nhất một thứ.");
  await pick(/Thứ Ba$/);
  await pick(/Thứ Năm$/);
  await pick(/^2 giờ$/);
  const end = day(27); // four whole weeks, whatever day it is today
  await sheet.getByRole("textbox", { name: "Ngày kết thúc" }).fill(shown(end));
  await button(page, "Tiếp").dblclick(); // the second click must not save
  await expect(sheet).toContainText("Thứ Ba, Thứ Năm hằng tuần, mỗi buổi 2 giờ");
  await expect(sheet).toContainText("8 buổi, tổng 16 giờ");
  await button(page, "Quay lại").click();
  await expect(days).toHaveCount(2);
  await button(page, "Quay lại").click();
  await expect(sheet.getByLabel("Tên task")).toHaveValue("Tập tiếng Anh");
  await pick(/^Cố định trong tuần/);
  await button(page, "Tiếp").click();
  const sent = writes(page);
  await button(page, "Lưu task").click();
  await expect(sheet).toHaveCount(0);
  await expect(row(page, "Tập tiếng Anh")).toBeVisible();
  expect(sent).toMatchObject([{ body: { title: "Tập tiếng Anh", repeat: { kind: "weekly", days: [2, 4], until: end }, due: { date: day(0) }, estimatedMin: 120 } }]);
});

test("signing in again over an open task form keeps what was typed, and the same save goes through once", async ({ page, context, baseURL }) => {
  await context.clearCookies();
  await signIn(context, baseURL!, { password: PASSWORD });
  await open(page, "/tasks");
  await button(page, "Thêm task").first().click();
  const sheet = page.getByRole("dialog", { name: "Thêm task" }), ask = page.getByRole("dialog", { name: "Đăng nhập lại" });
  await sheet.getByLabel("Tên task").fill("Làm bài tập đạo hàm");
  await sheet.getByRole("button", { name: /^Làm một lần/ }).click();
  await button(page, "Tiếp").click();
  await sheet.getByLabel("Mô tả").fill("Bài 1 đến 10");
  await context.clearCookies();
  const sent = writes(page);
  await button(page, "Lưu task").click();
  await expect(ask).toBeVisible();

  // Put off: the form is still there with everything in it.
  await ask.getByRole("button", { name: "Để sau" }).click();
  await expect(ask).toHaveCount(0);
  await expect(sheet.getByRole("alert").filter({ hasText: "Phiên đăng nhập đã hết" })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Làm bài tập đạo hàm" })).toBeVisible();
  await expect(sheet.getByLabel("Mô tả")).toHaveValue("Bài 1 đến 10");

  await button(page, "Lưu task").click();
  const password = ask.getByLabel("Mật khẩu", { exact: true });
  await expect(password).toBeFocused();
  await password.fill("sai-mat-khau");
  await page.keyboard.press("Enter");
  await expect(password).toHaveAccessibleDescription("Mật khẩu không đúng.");
  await expect(sheet.getByLabel("Mô tả")).toHaveValue("Bài 1 đến 10");
  await password.fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(ask).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  await expect(row(page, "Làm bài tập đạo hàm")).toHaveCount(1);
  const saves = sent.filter(({ path }) => path === "/tasks");
  expect(new Set(saves.map(({ key }) => key)).size).toBe(1);
  const { items } = await call<{ items: TaskDTO[] }>(page, "GET", "/tasks");
  expect(items).toMatchObject([{ title: "Làm bài tập đạo hàm", description: "Bài 1 đến 10" }]);
});

test("the checklist: quick ticks are all kept, and what is typed in the form can still be saved", async ({ page }) => {
  const task = await make(page, "Làm bài tập");
  await open(page, `/tasks/${task.id}`);
  const item = page.getByRole("textbox", { name: "Mục mới" });
  for (const [i, title] of ["Bài 1", "Bài 2", "Bài 3"].entries()) {
    await item.fill(title);
    await item.press("Enter");
    await expect(page.getByRole("checkbox")).toHaveCount(i + 1);
    await expect(item).toHaveValue("");
    await expect(item).toBeFocused();
  }
  await page.getByLabel("Tên task").fill("Làm bài tập đạo hàm");
  for (const title of ["Bài 1", "Bài 2", "Bài 3", "Bài 2"]) await page.getByRole("checkbox", { name: title }).click();
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Checklist 2/3" })).toBeVisible();
  expect(await get(page, task.id)).toMatchObject({ title: "Làm bài tập đạo hàm", checklist: [{ checked: true }, { checked: false }, { checked: true }] });

  await button(page, "Tùy chọn cho Bài 1").click();
  await page.getByRole("menuitem", { name: "Đổi tên" }).click();
  await page.getByRole("textbox", { name: "Tên mục" }).fill("Bài 1 và 4");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Bài 1 và 4" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Tùy chọn cho Bài 1 và 4").click();
  await page.getByRole("menuitem", { name: "Xóa mục" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(button(page, "Tùy chọn cho Bài 2")).toBeFocused();
});

test("the status on the page of a task, with a new estimate and progress", async ({ page }) => {
  const task = await make(page, "Ôn tập", { estimatedMin: 90 });
  await open(page, `/tasks/${task.id}`);
  await page.getByLabel("Ước lượng (phút)").fill("120");
  await expect(page.getByLabel("Còn lại (phút)")).toHaveValue("120");
  await page.getByLabel("Tiến độ (%)").fill("140");
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByLabel("Tiến độ (%)")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Tiến độ (%)").fill("40");
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByText("Đã lưu.")).toBeVisible();
  await choose(page, "Trạng thái", "Đã xong");
  await expect(toast(page)).toContainText("Đã xong");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  await choose(page, "Trạng thái", "Đang làm");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  expect(await get(page, task.id)).toMatchObject({ status: "in_progress", progressPct: 40, estimatedMin: 120 });
});

test("deleting a task says that its sessions go too, and the focus stays in the list", async ({ page }) => {
  await make(page, "Việc một");
  await make(page, "Việc hai");
  await page.reload();
  await expect(page.locator("[data-row]")).toHaveCount(2);
  const [first, second] = await page.locator("[data-row] a > span:first-child").allTextContents();
  await button(page, `Tùy chọn cho ${first}`).click();
  await page.getByRole("menuitem", { name: "Xóa task" }).click();
  const dialog = page.getByRole("dialog", { name: "Xóa task này?" });
  await expect(dialog).toContainText("mọi phiên học đã xếp cho nó");
  await dialog.getByRole("button", { name: "Xóa" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row(page, first!)).toHaveCount(0);
  await expect(row(page, second!)).toBeVisible();
  expect(await page.evaluate(() => document.activeElement !== document.body && document.querySelector("main")!.contains(document.activeElement))).toBe(true);

  // From its own page it leads back to the list, and the page says that it is gone.
  await row(page, second!).getByRole("link").click();
  await page.waitForURL(/\/tasks\/.+/);
  const address = page.url();
  await button(page, "Xóa").click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.goto(address);
  await expect(page.getByText("Không tìm thấy task này")).toBeVisible();
});

test("the page of a subject has its open tasks, and adds one to it", async ({ page }) => {
  const { id } = await subject(page);
  await open(page, `/subjects/${id}`);
  await expect(page.getByText("Môn này không còn task nào chưa xong.")).toBeVisible();
  await button(page, "Thêm task").click();
  await page.getByLabel("Tên task").fill("Đọc chương 1");
  await button(page, "Lưu luôn").click();
  await expect(row(page, "Đọc chương 1")).toBeVisible();
  const { items } = await call<{ items: TaskDTO[] }>(page, "GET", "/tasks");
  expect(items).toMatchObject([{ title: "Đọc chương 1", subjectId: id }]);
});

test("loading, and an error with a way to try again", async ({ page }) => {
  await make(page, "Việc một");
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/tasks?**", async (route) => { await held; await route.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "Có lỗi ở máy chủ." } } }); });
  await open(page, "/tasks");
  await expect(page.getByRole("status", { name: "Đang tải task" })).toBeVisible();
  release();
  await expect(page.getByText("Chưa tải được task")).toBeVisible({ timeout: 20_000 });
  await page.unroute("**/api/v1/tasks?**");
  await button(page, "Thử lại").click();
  await expect(row(page, "Việc một")).toBeVisible();
});

test("in columns a card is dragged to another status, the menu does the same, and the view stays in the address", async ({ page }) => {
  const task = await call<{ id: string }>(page, "POST", "/tasks", { title: "Viết luận" });
  await call(page, "POST", "/tasks", { title: "Đọc sách" });
  await open(page, "/tasks");
  await page.getByRole("radio", { name: "Cột" }).click();
  await expect(page).toHaveURL(/view=board/);
  const column = (status: string) => page.locator(`[data-column="${status}"]`);
  await expect(column("todo").locator("[data-row]")).toHaveCount(2);
  await column("todo").locator("[data-row]").filter({ hasText: "Viết luận" }).dragTo(column("in_progress"));
  await expect(column("in_progress")).toContainText("Viết luận");
  await expect(column("todo").locator("[data-row]")).toHaveCount(1);
  await expect.poll(async () => (await call<{ status: string }>(page, "GET", `/tasks/${task.id}`)).status).toBe("in_progress");
  await page.getByRole("button", { name: "Tùy chọn cho Đọc sách" }).click();
  await page.getByRole("menuitem", { name: "Đã xong" }).click();
  await expect(column("completed")).toContainText("Đọc sách");
  await page.reload();
  await expect(column("completed")).toContainText("Đọc sách");
  await page.getByRole("radio", { name: "Danh sách" }).click();
  await expect(page).not.toHaveURL(/view=/);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the columns are readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const [title, to] of [["Việc một có một cái tên khá dài để xem nó xuống dòng", null], ["Việc hai", "in_progress"], ["Việc ba", "blocked"], ["Việc bốn", "completed"]] as const) {
      const { id, version } = await call<{ id: string; version: number }>(page, "POST", "/tasks", { title, priority: "high", due: { date: "2026-01-05" } });
      if (to) await call(page, "POST", `/tasks/${id}/transition`, { to }, version);
    }
    await everySize(page, "/tasks?view=board", () => expect(page.getByText("Việc bốn")).toBeAttached());
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the task screens and their forms are readable at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { id } = await subject(page);
    await make(page, "Mua vở");
    await make(page, "Nộp báo cáo thí nghiệm có một cái tên khá dài để xem nó xuống dòng ra sao", { subjectId: id, priority: "high", due: { date: day(-1) } });
    await move(page, await make(page, "Vẽ biểu đồ", { priority: "low" }), "blocked");
    const task = await move(page, await make(page, "Làm bài tập", { subjectId: id, due: { date: day(1), time: "21:00" }, estimatedMin: 90 }), "in_progress");
    await call(page, "POST", `/tasks/${task.id}/checklist`, { title: "Bài 1" });
    await everySize(page, "/tasks?status=inbox", () => expect(row(page, "Mua vở")).toBeVisible());
    await everySize(page, "/tasks", () => expect(row(page, "Làm bài tập")).toBeVisible());
    await everySize(page, `/tasks/${task.id}`, () => expect(page.getByRole("checkbox", { name: "Bài 1" })).toBeVisible());
    for (const size of [360, 1440]) {
      // High enough for the whole form: a field that is half scrolled away cannot be measured.
      await page.setViewportSize({ width: size, height: 1200 });
      await open(page, "/tasks");
      await button(page, "Thêm task").first().click();
      await looksRight(page, `form ${size} px`, "[role=dialog]");
      await page.getByLabel("Tên task", { exact: true }).fill("Làm bài tập");
      for (const kind of [/^Làm một lần/, /^Mỗi ngày/, /^Việc lớn/, /^Cố định trong tuần/]) {
        await page.getByRole("dialog").getByRole("button", { name: kind }).click();
        await looksRight(page, `form ${kind} ${size} px`, "[role=dialog]");
        if (!String(kind).includes("Cố định")) await button(page, "Quay lại").click();
      }
      await button(page, "Tiếp").click();
      await looksRight(page, `form end ${size} px`, "[role=dialog]");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await button(page, "Thêm nhanh").click();
      await looksRight(page, `quick add ${size} px`, "[role=dialog]");
    }
  });
}
