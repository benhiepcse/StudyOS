import { expect, test, type Page } from "@playwright/test";
import type { BlockDTO } from "../../src/modules/calendar/domain";
import type { FocusDTO } from "../../src/modules/focus/domain";
import type { FocusList } from "../../src/modules/focus/service";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { admin, removeUsers } from "../integration/helpers";
import { call, everySize, looksRight, writes } from "./data";
import { hubOf, people } from "./people";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts are made here and removed at the end.
const ZONE = "Asia/Ho_Chi_Minh"; // of a new profile
test.use({ timezoneId: "America/Los_Angeles", locale: "en-US" });
test.afterAll(removeUsers);
let me = "";
test.beforeEach(async ({ page, context, baseURL }) => {
  me = (await signIn(context, baseURL!)).id;
  await open(page, "/focus");
});

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now());
const yesterday = () => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(Date.now() - 86_400_000);
/** As if this many seconds had gone by since the session started. */
async function pass(seconds: number, user = me) {
  for (const { id } of await admin`select id from app.focus_segments where user_id = ${user} and deleted_at is null order by start_at`) {
    await admin`update app.focus_segments set start_at = start_at - ${seconds} * interval '1 second', end_at = end_at - ${seconds} * interval '1 second' where id = ${id}`;
  }
}
const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string | RegExp) => main(page).getByRole("button", { name, exact: true });
const clock = (page: Page) => main(page).getByRole("timer");
const inBar = (page: Page) => page.locator(".top-bar").getByRole("link", { name: /^Đồng hồ học/ });
const toast = (page: Page) => page.locator(".toast");
const say = (page: Page) => page.locator(".top-bar__tools > [role=status]");
const day = (page: Page) => page.getByRole("region", { name: "Hôm nay" });
const rows = (page: Page) => day(page).getByRole("listitem");
const make = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const current = (page: Page) => call<FocusDTO | null>(page, "GET", "/focus/current");
const begin = (page: Page, more: object = {}) => call<FocusDTO>(page, "POST", "/focus/sessions", { mode: "countdown", targetMin: 25, ...more });
const list = (page: Page) => call<FocusList>(page, "GET", `/focus/sessions?from=${yesterday()}&to=${today()}`);
/** Any day but today, so that the time cannot be in the future. */
const manual = (page: Page, time: string, minutes: number, more = {}, date = yesterday()) => call<FocusDTO>(page, "POST", "/focus/manual", { date, time, minutes, ...more });

test("a countdown for a task: it shows in the bar and the tab of every page, waits, goes on and is written down", async ({ page }) => {
  const task = await make(page, "Ôn chương 3", { estimatedMin: 60 });
  await page.reload();
  const sent = writes(page);
  await main(page).getByRole("radio", { name: "45 phút" }).click();
  await expect(main(page).getByText("45:00")).toBeVisible();
  await main(page).getByRole("combobox", { name: "Học gì" }).fill("on chuong");
  await page.keyboard.press("Enter");
  await button(page, "Bắt đầu").click();
  await expect(clock(page)).toHaveAccessibleName("Còn 45 phút");
  await expect(main(page).getByRole("link", { name: "Ôn chương 3" })).toHaveAttribute("href", `/tasks/${task.id}`);
  await expect(clock(page)).toContainText(/^4[45]:\d\d$/);
  await expect(say(page)).toHaveText("Bắt đầu học, còn 45 phút.");
  expect(sent).toMatchObject([{ method: "POST", path: "/focus/sessions", body: { mode: "countdown", targetMin: 45, taskId: task.id } }]);
  await expect(page).toHaveTitle("45 phút · Timer · StudyOS");

  await page.locator(".top-bar__nav").getByRole("link", { name: "Kế hoạch" }).click();
  await expect(page).toHaveTitle("45 phút · Hôm nay · StudyOS");
  await expect(inBar(page)).toHaveAccessibleName("Đồng hồ học: đang học, còn 45 phút");
  await inBar(page).click();
  await button(page, "Dừng").click();
  await expect(button(page, "Tiếp tục")).toBeFocused();
  await expect(page).toHaveTitle("Đang dừng · Timer · StudyOS");
  const still = await clock(page).innerText();
  await page.waitForTimeout(1500);
  expect(await clock(page).innerText()).toBe(still);
  await button(page, "Tiếp tục").click();
  await expect(button(page, "Dừng")).toBeVisible();

  await pass(12 * 60);
  await page.reload();
  await expect(clock(page)).toHaveAccessibleName("Còn 33 phút");
  await button(page, "Kết thúc").click();
  const ask = page.getByRole("dialog", { name: "Xong task này chưa?" });
  await expect(toast(page)).toContainText("Đã ghi 12 phút học");
  await ask.getByRole("button", { name: "Chưa xong" }).click();
  await expect(ask).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Ôn chương 3");
  await expect(rows(page)).toContainText("12 phút");
  await expect(inBar(page)).toHaveCount(0);
  await expect(page).toHaveTitle("Timer · StudyOS");
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ status: "todo", remainingMin: 48 });
  // The same clock is offered the next time.
  await expect(main(page).getByRole("radio", { name: "45 phút" })).toBeChecked();
});

test("at the end it asks whether the task is done, and only a press ticks it", async ({ page }) => {
  const task = await make(page, "Nộp báo cáo", { estimatedMin: 60 });
  await begin(page, { taskId: task.id });
  await pass(40 * 60); // far past the end
  await page.reload();
  const ask = page.getByRole("group", { name: "Xong task này chưa?" });
  await expect(ask).toBeVisible();
  await expect(clock(page)).toHaveText("00:00");
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ status: "todo" });
  await ask.getByRole("button", { name: "Xong rồi" }).click();
  await expect(toast(page).filter({ hasText: "Đã ghi 25 phút học" })).toBeVisible();
  await expect(toast(page).filter({ hasText: "Đã xong “Nộp báo cáo”" })).toBeVisible();
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ status: "completed" });
  await expect(rows(page)).toContainText("25 phút");
});

test("five minutes left and the end are told once, on this page in words and elsewhere by a message, with a sound", async ({ page }) => {
  await begin(page);
  await pass(20 * 60 - 3);
  await page.reload();
  await expect(clock(page)).toBeVisible();
  await main(page).getByRole("switch", { name: "Âm báo khi hết giờ" }).focus(); // a key anywhere lets the page ring
  await page.keyboard.press("Shift");
  await expect(say(page)).toHaveText("Còn 5 phút.", { timeout: 8000 });
  await pass(5 * 60 - 12);
  await page.goto("/tasks");
  await expect(inBar(page)).toBeVisible();
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...rest) { document.documentElement.dataset.rung = String(Math.round(this.buffer!.duration)); start.apply(this, rest); };
  });
  await page.keyboard.press("Shift");
  await expect(toast(page)).toContainText("Hết giờ học", { timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem("focus-rung"))).toMatch(/ target$/);
  await expect(page.locator("html")).toHaveAttribute("data-rung", "2"); // the bell of two seconds, not the two notes
  await expect(toast(page)).toHaveCount(1);
  await toast(page).getByRole("button", { name: "Mở Timer" }).click();
  await expect(main(page).getByText("Hết giờ", { exact: true })).toBeVisible();
  // Switched off it stays silent, on this device.
  await main(page).getByRole("switch", { name: "Âm báo khi hết giờ" }).click();
  expect(await page.evaluate(() => localStorage.getItem("focus-sound"))).toBe("off");
});

test("a wrong clock on the device changes nothing", async ({ page }) => {
  await begin(page);
  await page.addInitScript(() => { const real = Date.now; Date.now = () => real() + 3 * 3_600_000; });
  await page.reload();
  await expect(clock(page)).toHaveAccessibleName("Còn 25 phút");
});

test("Pomodoro: the break starts by itself, can be skipped, and after it the clock waits", async ({ page }) => {
  await main(page).getByRole("radio", { name: "Pomodoro" }).click();
  await expect(main(page).getByText("Học 25 phút, nghỉ 5 phút. Sau 4 vòng thì nghỉ 15 phút.")).toBeVisible();
  await button(page, "Bắt đầu").click();
  await expect(main(page).getByText("Vòng 1, nghỉ dài sau vòng 4")).toBeVisible();
  await pass(26 * 60);
  await page.reload();
  await expect(clock(page)).toHaveAccessibleName("Còn 4 phút");
  await expect(main(page).getByText("Đang nghỉ")).toBeVisible();
  await button(page, "Học tiếp ngay").click();
  await expect(main(page).getByText("Vòng 2, nghỉ dài sau vòng 4")).toBeVisible();
  await pass(31 * 60);
  await page.reload();
  await expect(main(page).getByText("Hết giờ nghỉ", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Đã học 50 phút")).toBeVisible();
  await button(page, "Kết thúc").click();
  await expect(rows(page)).toContainText("50 phút");
  await expect(page.getByRole("dialog")).toHaveCount(0); // for no task, so there is nothing to ask
});

test("after four hours it asks, and minutes can be taken off at once", async ({ page }) => {
  await begin(page, { mode: "stopwatch", targetMin: undefined });
  await pass(9 * 3600);
  await page.reload();
  const ask = page.getByRole("group", { name: "Bạn còn học không?" });
  await expect(clock(page)).toHaveText("4:00:00");
  await ask.getByRole("textbox").fill("300");
  await ask.getByRole("button", { name: "Kết thúc với số phút này" }).click();
  await expect(ask).toContainText("Đồng hồ ghi 240 phút.");
  await expect(ask.getByRole("textbox")).toBeFocused();
  await ask.getByRole("textbox").fill("90");
  await page.keyboard.press("Enter");
  await expect(toast(page)).toContainText("Đã ghi 1 giờ 30 học");
  expect((await list(page)).sessions.map(({ focusSec }) => focusSec)).toEqual([5400]);
});

test("when the minutes cannot be taken off, the session is safe and the form has what was typed", async ({ page }) => {
  await begin(page, { mode: "stopwatch", targetMin: undefined });
  await pass(5 * 3600);
  await page.reload();
  await page.route("**/focus/sessions/*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
  const ask = page.getByRole("group", { name: "Bạn còn học không?" });
  await ask.getByRole("textbox").fill("75");
  await ask.getByRole("button", { name: "Kết thúc với số phút này" }).click();
  const form = page.getByRole("dialog", { name: "Sửa phiên học" });
  await expect(form.getByRole("textbox", { name: "Số phút đã học" })).toHaveValue("75");
  await page.unroute("**/focus/sessions/*");
  await form.getByRole("button", { name: "Lưu" }).click();
  await expect(form).toHaveCount(0);
  expect((await list(page)).sessions.map(({ focusSec }) => focusSec)).toEqual([4500]);
});

test("Học ngay starts from a task, a session of today and a subject; a second start shows the one that runs", async ({ page }) => {
  const [first, second] = [await make(page, "Ôn chương 3"), await make(page, "Viết báo cáo")];
  const subject = await call<{ id: string }>(page, "POST", "/subjects", { name: "Giải tích 2", color: "courses", newSemester: { name: "Học kỳ 1" } });
  await call<BlockDTO>(page, "POST", "/time-blocks", { taskId: second.id, start: { date: today(), time: "00:10" }, end: { date: today(), time: "00:40" } });
  await open(page, "/tasks");
  await button(page, "Tùy chọn cho Ôn chương 3").click();
  await page.getByRole("menuitem", { name: "Học ngay" }).click();
  await expect(page).toHaveURL("/focus");
  await expect(clock(page)).toHaveAccessibleName("Còn 25 phút");
  expect(await current(page)).toMatchObject({ taskId: first.id, mode: "countdown", targetSec: 1500 });

  await open(page, "/today");
  await button(page, "Học ngay: Viết báo cáo").click();
  await expect(page).toHaveURL(`/focus?for=task:${second.id}`);
  const note = page.getByRole("group", { name: "Phiên khác đang mở" });
  await expect(note).toContainText("Viết báo cáo");
  await expect(main(page).getByRole("heading", { name: "Ôn chương 3" })).toBeVisible();
  await pass(5 * 60);
  await note.getByRole("button", { name: "Kết thúc và học việc mới" }).click();
  await expect(main(page).getByRole("heading", { name: "Viết báo cáo" })).toBeVisible();
  await expect(page).toHaveURL("/focus");
  await expect(rows(page)).toContainText(["Ôn chương 3"]);

  await button(page, "Hủy phiên").click();
  await page.getByRole("dialog", { name: "Hủy phiên này?" }).getByRole("button", { name: "Hủy phiên" }).click();
  await expect(button(page, "Bắt đầu")).toBeVisible();
  expect(await current(page)).toBeNull();
  await open(page, "/subjects");
  await button(page, "Học ngay: Giải tích 2").click();
  await expect(main(page).getByRole("heading", { name: "Giải tích 2" })).toBeVisible();
  expect(await current(page)).toMatchObject({ subjectId: subject.id, taskId: null });
  await open(page, `/tasks/${first.id}`);
  await expect(button(page, "Học ngay")).toBeVisible();
});

test("the other device was first: the page takes over what happened there", async ({ page }) => {
  await begin(page);
  await page.reload();
  await expect(button(page, "Dừng")).toBeVisible();
  // Without the message about the change, as when the connection was lost for a moment.
  const session = (await current(page))!;
  await page.route("**/focus/current", (route) => route.abort());
  await call(page, "POST", `/focus/sessions/${session.id}/action`, { action: "pause" }, session.version);
  await page.unroute("**/focus/current");
  await button(page, /^(Dừng|Tiếp tục)$/).click();
  await expect(button(page, /^(Dừng|Tiếp tục)$/)).toBeVisible();
  const now = (await current(page))!;
  await expect(button(page, now.state === "running" ? "Dừng" : "Tiếp tục")).toBeVisible();
});

test("time without the clock: problems point at the field, an overlap keeps what was typed, and it can be corrected and deleted", async ({ page }) => {
  const task = await make(page, "Ôn chương 3", { estimatedMin: 100 });
  await manual(page, "08:00", 60);
  await page.reload();
  await button(page, "Ghi giờ đã học").click();
  const form = page.getByRole("dialog", { name: "Ghi giờ đã học" });
  await form.getByRole("button", { name: "Ghi giờ" }).click();
  await expect(form.getByRole("textbox", { name: "Bắt đầu lúc" })).toBeFocused();
  await expect(form).toContainText("Nhập số phút, từ 1 trở lên.");
  await form.getByRole("combobox", { name: "Học gì" }).fill("chương 3");
  await page.keyboard.press("Enter");
  await form.getByRole("textbox", { name: "Ngày" }).fill(yesterday().split("-").reverse().join("/"));
  await form.getByRole("textbox", { name: "Bắt đầu lúc" }).fill("08:30");
  await form.getByRole("textbox", { name: "Số phút đã học" }).fill("45");
  await form.getByRole("button", { name: "Ghi giờ" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "Khoảng giờ này đã có giờ học khác" })).toBeVisible();
  await expect(form.getByRole("textbox", { name: "Số phút đã học" })).toHaveValue("45");
  await form.getByRole("textbox", { name: "Bắt đầu lúc" }).fill("10:00");
  await form.getByRole("button", { name: "Ghi giờ" }).click();
  await expect(form).toHaveCount(0);
  await expect(toast(page)).toContainText("Đã ghi 45 phút học");
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ remainingMin: 55 });

  await button(page, "Ngày trước").click();
  const past = page.getByRole("region", { name: "Hôm qua" });
  await expect(past).toContainText("Đã học 1 giờ 45");
  await past.getByRole("button", { name: "Sửa phiên 10:00, Ôn chương 3" }).click();
  const edit = page.getByRole("dialog", { name: "Sửa phiên học" });
  await edit.getByRole("textbox", { name: "Số phút đã học" }).fill("50");
  await edit.getByRole("button", { name: "Lưu" }).click();
  await expect(edit).toContainText("Phiên này có 45 phút. Chỉ bớt được, không thêm được.");
  // Changed elsewhere in the meantime: both are kept until the person chooses.
  const saved = (await list(page)).sessions.find(({ taskId }) => taskId === task.id)!;
  await call(page, "PATCH", `/focus/sessions/${saved.id}`, { minutes: 40 }, saved.version);
  await edit.getByRole("textbox", { name: "Số phút đã học" }).fill("30");
  await edit.getByRole("button", { name: "Lưu" }).click();
  await expect(edit).toContainText("Dữ liệu đã đổi ở nơi khác");
  await edit.getByRole("button", { name: "Giữ nội dung của tôi" }).click();
  await edit.getByRole("button", { name: "Lưu" }).click();
  await expect(edit).toHaveCount(0);
  await expect(past).toContainText("Đã học 1 giờ 30");
  await past.getByRole("button", { name: "Xóa phiên 10:00, Ôn chương 3" }).click();
  await page.getByRole("dialog", { name: "Xóa phiên học này?" }).getByRole("button", { name: "Xóa" }).click();
  await expect(past.getByRole("listitem")).toHaveCount(1);
  await expect(past).toContainText("Đã học 1 giờ");
  expect(await call(page, "GET", `/tasks/${task.id}`)).toMatchObject({ remainingMin: 100 });
});

test("a task of a hub asks for the own part, and is called lost after leaving", async ({ page, browser, baseURL }) => {
  const [owner] = await people(browser, baseURL!, ["Bình"]);
  const hub = await hubOf([owner!]);
  await call(page, "POST", "/hubs/join", { code: hub.code });
  await call(owner!, "POST", `/hubs/${hub.id}/tasks`, { title: "Vẽ sơ đồ", assignees: [{ userId: me }] });
  await open(page, "/focus");
  await main(page).getByRole("combobox", { name: "Học gì" }).fill("so do");
  await expect(page.getByRole("option", { name: /Vẽ sơ đồ/ })).toBeVisible(); // the tasks of the hub load after the page
  await page.keyboard.press("Enter");
  await button(page, "Bắt đầu").click();
  await expect(main(page).getByRole("link", { name: "Vẽ sơ đồ" })).toHaveAttribute("href", `/hubs/${hub.id}`);
  await pass(10 * 60);
  await page.reload();
  await button(page, "Kết thúc").click();
  await page.getByRole("dialog", { name: "Xong phần của bạn chưa?" }).getByRole("button", { name: "Xong rồi" }).click();
  await expect(toast(page).filter({ hasText: "Đã xong phần của bạn trong “Vẽ sơ đồ”" })).toBeVisible();
  await call(page, "POST", `/hubs/${hub.id}/leave`);
  await page.reload();
  await expect(rows(page)).toContainText("Task nhóm không còn xem được");
  await owner!.context.close();
});

test("the bar has room for the running time at every width", async ({ page }) => {
  await begin(page, { mode: "stopwatch", targetMin: undefined });
  await pass(3 * 3600);
  await page.reload();
  const tight: string[] = [];
  for (const width of [360, 390, 767, 768, 899, 900, 1023, 1024, 1179, 1180, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(inBar(page).locator("[aria-hidden]").last()).toHaveText(/^3:00:\d\d$/);
    const [bar, tools, link, logo] = await Promise.all([".top-bar__body", ".top-bar__tools", ".focus-clock", ".top-bar__logo"].map(async (part) => (await page.locator(part).boundingBox())!));
    expect(tools!.x + tools!.width, `${width}`).toBeLessThanOrEqual(bar!.x + bar!.width);
    const before = width < 768 ? logo! : (await page.locator(".top-bar__nav li").last().boundingBox())!;
    if (before.x + before.width > link!.x) tight.push(`${width}: ${Math.round(before.x + before.width - link!.x)} px too wide`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBe(0);
  }
  expect(tight).toEqual([]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`every state looks right at every size, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const shot = async (name: string) => {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `docs/screenshots/focus/${name}-${width}-${colorScheme}.png` });
      }
    };
    const task = await make(page, "Ôn chương 3: tích phân bội và ứng dụng", { estimatedMin: 120 });
    await everySize(page, "/focus", () => expect(button(page, "Bắt đầu")).toBeVisible());
    await shot("setup");
    // Early in the day there may be no room for this yet.
    await admin`with s as (insert into app.focus_sessions (user_id, mode, state, source, task_id) values (${me}, 'stopwatch', 'done', 'manual', ${task.id}) returning id)
      insert into app.focus_segments (session_id, user_id, kind, start_at, end_at) select id, ${me}, 'focus', now() - interval '50 minutes', now() - interval '12 minutes' from s`;
    await begin(page, { taskId: task.id });
    await pass(9 * 60);
    await everySize(page, "/focus", () => expect(button(page, "Dừng")).toBeVisible());
    await shot("running");
    await pass(60 * 60);
    await open(page, "/focus");
    await expect(button(page, "Xong rồi")).toBeVisible();
    await looksRight(page, "the end");
    await shot("end");
    const done = (await current(page))!;
    await call(page, "POST", `/focus/sessions/${done.id}/action`, { action: "finish" }, done.version);
    await begin(page, { mode: "stopwatch", targetMin: undefined });
    await pass(5 * 3600);
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, "/focus");
    await expect(button(page, "Còn, học tiếp")).toBeVisible();
    await looksRight(page, "four hours, 360 px");
    await shot("idle");
    await button(page, "Ghi giờ đã học").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await looksRight(page, "the form", "[role=dialog]");
    await shot("form");
  });
}
