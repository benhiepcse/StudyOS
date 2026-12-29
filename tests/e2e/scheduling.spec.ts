import { expect, test, type Page } from "@playwright/test";
import type { BlockDTO } from "../../src/modules/calendar/domain";
import { weekDates } from "../../src/modules/calendar/plan";
import type { AvailabilityDTO, EffortDTO, HistoryItem, PlanDTO } from "../../src/modules/scheduling/dto";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people } from "./people";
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
const [MON, TUE, , THU, FRI] = weekDates(day(7), 1) as [string, string, string, string, string];
const WEEK = `/week?day=${MON}`;
const at = (date: string, time: string) => ({ date, time });

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const toast = (page: Page) => page.locator(".toast");
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
const make = (page: Page, title: string, more = {}) => call<TaskDTO>(page, "POST", "/tasks", { title, ...more });
const block = (page: Page, task: TaskDTO, date: string, start: string, end: string) => call<BlockDTO>(page, "POST", "/time-blocks", { taskId: task.id, start: at(date, start), end: at(date, end) });
const sessions = (page: Page) => call<BlockDTO[]>(page, "GET", `/time-blocks?from=${MON}&to=${weekDates(MON, 1)[6]}`);
const history = (page: Page) => call<HistoryItem[]>(page, "GET", "/schedule-plans");

/** Free in the mornings of every day. */
async function mornings(page: Page) {
  const { version } = await call<AvailabilityDTO>(page, "GET", "/availability");
  await call(page, "PATCH", "/availability", { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "08:00", localEnd: "12:00", kind: "available" })) }, version);
}
/** A week with a session on top of an event, two tasks without a session, and one that nobody knows the length of. */
async function week(page: Page) {
  await mornings(page);
  const essay = await make(page, "Viết báo cáo Lịch sử", { due: at(FRI, "17:00"), estimatedMin: 60 });
  await block(page, essay, TUE, "09:00", "10:00");
  await call(page, "POST", "/events", { title: "Họp lớp", kind: "other", start: at(TUE, "09:00"), end: at(TUE, "10:30") });
  await make(page, "Ôn chương 3", { due: at(THU, "17:00"), estimatedMin: 90, priority: "high" });
  await make(page, "Làm bài tập Lý", { due: at(FRI, "20:00"), estimatedMin: 60 });
  await make(page, "Đọc tài liệu", { due: at(FRI, "21:00") });
}
async function balance(page: Page) {
  await open(page, WEEK);
  await button(page, "Cân bằng tuần").click();
  const sheet = dialog(page, "Cân bằng tuần");
  await expect(sheet.getByRole("heading", { name: "Trước và sau" })).toBeVisible();
  return sheet;
}
const ticks = (page: Page) => page.getByRole("dialog").getByRole("listitem").getByRole("checkbox");

test("free hours: change a day, copy it, set the limits, and the profile beside it can still be saved", async ({ page }) => {
  const hours = page.getByRole("form", { name: "Giờ học của tôi" });
  await expect(hours).toContainText("đang dùng tạm");
  const monday = hours.getByRole("button", { name: /^Thứ Hai/ });
  await expect(monday).toContainText("08:00–11:30, 13:30–17:00, 19:00–22:00");
  await monday.click();
  await expect(monday).toHaveAttribute("aria-expanded", "true");
  const first = hours.getByRole("group", { name: "Thứ Hai, khoảng 1: rảnh" });
  await first.getByRole("textbox", { name: "Rảnh từ" }).fill("07:00");
  await hours.getByRole("button", { name: "Bỏ khoảng 3 của Thứ Hai" }).click();
  await hours.getByRole("button", { name: "Giờ nghỉ" }).click();
  await hours.getByRole("button", { name: "Lưu giờ học" }).click();
  const rest = hours.getByRole("group", { name: "Thứ Hai, khoảng 3: nghỉ" });
  await expect(rest.getByRole("textbox", { name: "Nghỉ từ" })).toBeFocused(); // the first wrong field
  await expect(rest).toContainText("Nhập giờ bắt đầu.");
  await rest.getByRole("textbox", { name: "Nghỉ từ" }).fill("15:00");
  await rest.getByRole("textbox", { name: "Đến" }).fill("15:30");
  await hours.getByRole("button", { name: "Chép sang" }).click();
  await page.getByRole("menuitem", { name: "Thứ Hai đến Thứ Sáu" }).click();
  await hours.getByRole("combobox", { name: "Tối đa ngày thường" }).click();
  await page.getByRole("option", { name: "3 giờ", exact: true }).click();
  // Typed into the profile before the hours are saved: that must not become a conflict.
  await page.getByRole("textbox", { name: "Tên hiển thị" }).fill("Ánh Nguyễn");
  await hours.getByRole("button", { name: "Lưu giờ học" }).click();
  await expect(hours.getByRole("status").filter({ hasText: "Đã lưu." })).toBeVisible();
  await expect(hours).not.toContainText("đang dùng tạm");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Đã lưu.")).toHaveCount(2);
  const saved = await call<AvailabilityDTO>(page, "GET", "/availability");
  expect(saved.limits.dailyCapMin).toBe(180);
  for (const weekday of [1, 5]) {
    expect(saved.rules.filter((rule) => rule.weekday === weekday).map(({ localStart, localEnd, kind }) => `${kind} ${localStart}–${localEnd}`).sort())
      .toEqual(["available 07:00–11:30", "available 13:30–17:00", "break 15:00–15:30"]);
  }
  expect(saved.rules.filter(({ weekday }) => weekday === 6)).toHaveLength(3);
  expect((await call(page, "GET", "/me") as { displayName: string }).displayName).toBe("Ánh Nguyễn");
  // And the other way round: the hours after the profile.
  await hours.getByRole("combobox", { name: "Nghỉ giữa hai phiên" }).click();
  await page.getByRole("option", { name: "15 phút", exact: true }).click();
  await hours.getByRole("button", { name: "Lưu giờ học" }).click();
  await expect.poll(async () => (await call<AvailabilityDTO>(page, "GET", "/availability")).limits.breakMin).toBe(15);
});

test("a day that differs from the week is added and removed", async ({ page }) => {
  await page.getByRole("button", { name: "Thêm ngày" }).click();
  const sheet = dialog(page, "Thêm ngày khác thường");
  await sheet.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(sheet).toContainText("Chọn ngày.");
  await sheet.getByRole("textbox", { name: "Từ ngày" }).fill(shown(TUE));
  await sheet.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const row = page.getByRole("region", { name: "Ngày khác thường" }).getByRole("listitem");
  await expect(row).toContainText("Bận, cả ngày");
  await row.getByRole("button", { name: /^Xóa Bận/ }).click();
  await expect(row).toHaveCount(0);
  expect((await call<AvailabilityDTO>(page, "GET", "/availability")).exceptions).toEqual([]);
});

test("a week is balanced: nothing changes before it is applied, a part can be left out, and the message takes it back", async ({ page }) => {
  await week(page);
  const before = await sessions(page), sheet = await balance(page);
  await expect(sheet).toContainText("Đọc tài liệu");
  await expect(sheet).toContainText("Chưa biết việc này còn cần bao nhiêu phút.");
  await expect(sheet).toContainText("Giờ cũ trùng với “Họp lớp”.");
  await expect(sheet.getByText("Trước", { exact: true }).first()).toBeVisible();
  await expect(sheet.getByText("Sau", { exact: true }).first()).toBeVisible();
  expect(await sessions(page)).toEqual(before);

  const all = await ticks(page).count();
  expect(all).toBeGreaterThan(1);
  const physics = sheet.getByRole("listitem").filter({ hasText: "Việc còn" }).filter({ hasText: "Làm bài tập Lý" }).getByRole("checkbox");
  await physics.click();
  await expect(physics).not.toBeChecked();
  const sent = writes(page);
  await sheet.getByRole("button", { name: /^Áp dụng \d+ thay đổi$/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText(/Đã áp dụng \d+ thay đổi/);
  expect((sent[0]!.body as { groupIds: string[] }).groupIds).toHaveLength(all - 1);
  const after = await sessions(page);
  expect(after.map(({ taskTitle }) => taskTitle)).toEqual(expect.arrayContaining(["Viết báo cáo Lịch sử", "Ôn chương 3"]));
  expect(after.map(({ taskTitle }) => taskTitle)).not.toContain("Làm bài tập Lý");
  await expect(page.locator("[data-block]").filter({ hasText: "Ôn chương 3" }).first()).toBeVisible();

  await toast(page).getByRole("button", { name: "Hoàn tác" }).click();
  await expect(toast(page).filter({ hasText: "Đã hoàn tác" })).toBeVisible();
  expect((await sessions(page)).map(({ startAt, endAt, taskTitle }) => ({ startAt, endAt, taskTitle }))).toEqual(before.map(({ startAt, endAt, taskTitle }) => ({ startAt, endAt, taskTitle })));
});

test("a rejected proposal changes nothing", async ({ page }) => {
  await week(page);
  const before = await sessions(page), sheet = await balance(page);
  await sheet.getByRole("button", { name: "Bỏ đề xuất" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(toast(page)).toContainText("Lịch của bạn vẫn như cũ.");
  expect(await sessions(page)).toEqual(before);
  expect(await history(page)).toEqual([]);
});

test("a proposal that is out of date says so, applies nothing and is made again", async ({ page }) => {
  await week(page);
  const sheet = await balance(page), before = await sessions(page);
  // The screen usually hears of the change before anyone can press. Here it does not, so that the server has to refuse.
  let deaf = true;
  await page.route(/\/schedule-plans\/[^/]+$/, (route) => (deaf && route.request().method() === "GET" ? route.abort() : route.continue()));
  await call(page, "POST", "/events", { title: "Khám răng", kind: "other", start: at(MON, "08:00"), end: at(MON, "11:00") }); // on another device
  await sheet.getByRole("button", { name: /^Áp dụng/ }).click();
  await expect(sheet.getByRole("alert")).toContainText("Đề xuất này không còn dùng được.");
  await expect(sheet.getByRole("button", { name: /^Áp dụng/ })).toHaveCount(0);
  expect(await sessions(page)).toEqual(before);
  deaf = false;
  await sheet.getByRole("button", { name: "Tạo lại đề xuất" }).click();
  await expect(sheet.getByRole("button", { name: /^Áp dụng \d/ })).toBeEnabled();
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await sheet.getByRole("button", { name: /^Áp dụng \d/ }).click();
  await expect(sheet).toHaveCount(0);
  expect((await sessions(page)).length).toBeGreaterThan(before.length);
});

test("the history on the calendar takes the newest one back and says what has to stay", async ({ page }) => {
  await week(page);
  const sheet = await balance(page);
  await sheet.getByRole("button", { name: /^Áp dụng \d/ }).click();
  await expect(sheet).toHaveCount(0);
  const mine = (await sessions(page)).find(({ taskTitle }) => taskTitle === "Ôn chương 3")!;
  await call(page, "PATCH", `/time-blocks/${mine.id}`, { locked: true }, mine.version);
  await open(page, "/calendar");
  await button(page, "Xếp tự động").click();
  await page.getByRole("menuitem", { name: "Lịch sử xếp lịch" }).click();
  const past = dialog(page, "Lịch sử xếp lịch");
  await expect(past.getByRole("listitem")).toContainText("Cân bằng tuần");
  await past.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(past.getByRole("status").first()).toContainText("“Ôn chương 3”: đã được sửa sau đó");
  await expect(past.getByRole("button", { name: "Hoàn tác" })).toHaveCount(0);
  expect((await sessions(page)).map(({ id }) => id)).toContain(mine.id);
});

test("an unknown length is given in the preview, and the proposal is made again with it", async ({ page }) => {
  await week(page);
  const sheet = await balance(page);
  await sheet.getByRole("group", { name: "Số phút còn lại của Đọc tài liệu" }).getByRole("button", { name: "30 phút" }).click();
  await expect(sheet.getByRole("listitem").filter({ hasText: "Đọc tài liệu" }).filter({ hasText: "Việc còn 30 phút" })).toBeVisible();
  await expect(sheet).not.toContainText("Chưa biết việc này");
});

test("one task that does not fit: the ways out are read, one is chosen", async ({ page }) => {
  await mornings(page);
  const task = await make(page, "Đồ án lớn", { due: at(day(1), "23:00"), estimatedMin: 600 });
  await open(page, `/tasks/${task.id}`);
  await button(page, "Xếp giờ làm").click();
  await page.getByRole("menuitem", { name: "Làm ngày mai" }).click();
  const sheet = dialog(page, "Làm ngày mai");
  await expect(sheet.getByRole("status").first()).toContainText("Không đủ giờ cho “Đồ án lớn”");
  await expect(sheet.getByRole("button", { name: "Áp dụng" })).toBeDisabled();
  await sheet.getByRole("radio", { name: /^Giữ lịch như cũ/ }).click();
  await expect(sheet.getByRole("button", { name: "Giữ lịch như cũ" })).toBeVisible();
  await sheet.getByRole("radio", { name: /^Làm được bao nhiêu/ }).click();
  await sheet.getByRole("button", { name: /^Áp dụng \d/ }).click();
  await expect(sheet).toHaveCount(0);
  const [made] = await history(page);
  expect((await call<PlanDTO>(page, "GET", `/schedule-plans/${made!.id}`)).choice?.option).toBe("split");
});

test("the notice of the evening opens the late tasks once, and the overdue card has the same button", async ({ page }) => {
  await mornings(page);
  await make(page, "Nộp bài cũ", { due: at(day(-1), "10:00"), estimatedMin: 30 });
  await open(page, "/today?plan=overdue");
  const sheet = dialog(page, "Xếp lại việc trễ");
  await expect(sheet).toContainText("Nộp bài cũ");
  await expect(page).toHaveURL(/\/today$/);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await button(page, "Xếp lại việc trễ").click();
  await expect(sheet).toContainText("Nộp bài cũ");
});

test("a clash is warned about on Hôm nay and Tổng quan, with the way to put it right", async ({ page }) => {
  await week(page);
  for (const path of ["/today", "/dashboard"]) {
    await open(page, path);
    await expect(page.getByRole("region", { name: "Cảnh báo về lịch" })).toContainText("“Viết báo cáo Lịch sử” trùng với lịch cố định lúc 09:00");
  }
  const box = page.getByRole("region", { name: "Cảnh báo về lịch" });
  await box.getByRole("listitem").filter({ hasText: "Trùng giờ" }).getByRole("button").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /^Áp dụng \d/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(box).toHaveCount(0);
});

test("my minutes of a hub task are only mine, and the hub schedules my part", async ({ page, browser, baseURL }) => {
  const [me, other] = await people(browser, baseURL!, ["Lan", "Minh"]) as [Awaited<ReturnType<typeof people>>[number], Awaited<ReturnType<typeof people>>[number]];
  const hub = await hubOf([me, other]);
  const task = await call<{ id: string }>(me, "POST", `/hubs/${hub.id}/tasks`, { title: "Làm slide", estimatedMin: 120, due: at(FRI, "17:00"), assignees: [{ userId: me.id, isPrimary: true }, { userId: other.id, isPrimary: false }] });
  const mine = await me.context.newPage();
  await mornings(Object.assign(mine, { url: () => baseURL! }));
  await open(mine, `/hubs/${hub.id}?tab=board&task=${task.id}`);
  const form = mine.getByRole("form", { name: "Giờ của tôi" });
  await expect(form).toContainText("Chỉ mình bạn thấy số này.");
  await form.getByRole("button", { name: "Dùng gợi ý 1 giờ" }).click();
  await expect(form.getByRole("textbox", { name: "Tôi còn cần (phút)" })).toHaveValue("60");
  await form.getByRole("button", { name: "Lưu giờ" }).click();
  await expect(form.getByRole("status")).toHaveText("Đã lưu.");
  expect((await call<EffortDTO>(me, "GET", `/hub-tasks/${task.id}/effort`)).remainingMin).toBe(60);
  expect((await call<EffortDTO>(other, "GET", `/hub-tasks/${task.id}/effort`)).remainingMin).toBeNull();
  await open(mine, `/hubs/${hub.id}`);
  await mine.getByRole("button", { name: "Xếp phần việc của tôi" }).click();
  await expect(mine.getByRole("dialog", { name: "Xếp phần việc của tôi" })).toContainText("Làm slide");
  await me.context.close();
  await other.context.close();
});

test("the keyboard goes through the whole of it", async ({ page }) => {
  await week(page);
  await open(page, WEEK);
  await button(page, "Cân bằng tuần").focus();
  await page.keyboard.press("Enter");
  const sheet = dialog(page, "Cân bằng tuần");
  await expect(ticks(page).first()).toBeVisible();
  await ticks(page).first().focus();
  await page.keyboard.press("Space");
  await expect(ticks(page).first()).not.toBeChecked();
  await page.keyboard.press("Space");
  const apply = sheet.getByRole("button", { name: /^Áp dụng \d/ });
  for (let i = 0; i < 40 && !(await apply.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(apply).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sheet).toHaveCount(0);
  expect(await history(page)).toHaveLength(1);
});

test("on a phone one side is shown at a time", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await week(page);
  const sheet = await balance(page), sides = sheet.getByRole("radiogroup", { name: "Xem lịch" });
  await expect(sides.getByRole("radio", { name: "Sau" })).toBeChecked();
  await expect(sheet.getByText("Dời tới").first()).toBeVisible();
  await sides.getByRole("radio", { name: "Trước" }).click();
  await expect(sheet.getByText("Dời đi").first()).toBeVisible();
  await expect(sheet.getByText("Dời tới")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`every part is readable at every size, ${theme}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await week(page);
    await make(page, "Nộp bài cũ", { due: at(day(-1), "10:00"), estimatedMin: 30 });
    for (const width of [360, 768, 1024, 1440]) {
      const size = `${theme} ${width}`, shot = (name: string) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}-${theme}-${width}.png` });
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      await balance(page);
      await shot("preview");
      await page.setViewportSize({ width, height: 2600 }); // the whole of it at once
      await looksRight(page, `preview ${size}`, "[role=dialog]");
      await shot("preview-whole");
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await looksRight(page, `week ${size}`);
      await open(page, "/today");
      await expect(page.getByRole("region", { name: "Cảnh báo về lịch" })).toBeVisible();
      await expect(button(page, "Xếp lại việc trễ")).toBeVisible();
      await looksRight(page, `today ${size}`);
      await shot("today");
      await open(page, "/dashboard");
      await expect(page.getByRole("region", { name: "Cảnh báo về lịch" })).toBeVisible();
      await looksRight(page, `dashboard ${size}`);
      await shot("dashboard");
      await open(page, "/settings");
      await page.getByRole("button", { name: /^Thứ Hai/ }).click();
      await looksRight(page, `settings ${size}`);
      await shot("settings");
    }
  });
}
