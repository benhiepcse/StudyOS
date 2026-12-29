import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { HubTaskDTO, SprintDTO, WorkDTO } from "../../src/modules/hub-tasks/domain";
import { addDays, localParts } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { contrastOnPage, tooLow } from "./contrast";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";

test.afterAll(removeUsers);

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const column = (page: Page, name: string) => page.getByRole("list", { name, exact: true });
const card = (page: Page, title: string) => page.locator("[data-task]").filter({ hasText: title });
const face = (page: Page, title: string) => card(page, title).locator("button").first();
const panel = (page: Page, title: string) => page.getByRole("dialog", { name: title });
const titles = (page: Page, name: string) => column(page, name).locator("[data-task] .line-clamp-3.font-semibold").allInnerTexts();
const today = () => localParts(Date.now(), "Asia/Ho_Chi_Minh").date;

interface Scene { a: Person; b: Person; hub: string; page: Page; add: (title: string, more?: object, status?: string) => Promise<HubTaskDTO>; work: () => Promise<WorkDTO> }
/** Two people in a hub, and the browser of the first. */
async function scene(page: Page, browser: Browser, baseURL: string): Promise<Scene> {
  const [a, b] = await people(browser, baseURL, ["Lê An", "Trần Bình"]) as [Person, Person];
  const { id: hub } = await hubOf([a, b], "Đồ án Nhúng K68");
  await page.context().addCookies(await a.context.cookies());
  return {
    a, b, hub, page,
    work: () => call<WorkDTO>(a, "GET", `/hubs/${hub}/work`),
    async add(title, more = {}, status) {
      const task = await call<HubTaskDTO>(a, "POST", `/hubs/${hub}/tasks`, { title, ...more });
      return status ? call<HubTaskDTO>(a, "POST", `/hub-tasks/${task.id}/move`, { status, before: null }) : task;
    },
  };
}
/** Opens a page, and waits until it hears of changes. */
async function listen(page: Page, path: string) {
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, path);
  await listening;
}
/** Drags with the mouse to a point of another element, and lets go unless `hold`. */
async function drag(page: Page, from: Locator, to: Locator, part = 0.5, hold = false) {
  const start = (await from.boundingBox())!, end = (await to.boundingBox())!;
  await page.mouse.move(start.x + 40, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + 60, start.y + start.height / 2 + 4, { steps: 3 });
  await page.mouse.move(end.x + end.width / 2, end.y + end.height * part, { steps: 8 });
  if (!hold) await page.mouse.up();
}

test("the first task: from the empty board, in a column, and with every field", async ({ page, browser, baseURL }) => {
  const { hub, work } = await scene(page, browser, baseURL!);
  await open(page, `/hubs/${hub}?tab=board`);
  await button(page, "Thêm task đầu tiên").click();
  const sheet = page.getByRole("dialog", { name: "Thêm task cho nhóm" });
  await sheet.getByLabel("Tên task").press("Enter");
  await expect(sheet.getByLabel("Tên task")).toHaveAccessibleDescription("Nhập tên task.");
  await sheet.getByLabel("Tên task").fill("Vẽ sơ đồ mạch");
  await sheet.getByRole("checkbox", { name: "Trần Bình" }).click();
  await sheet.getByRole("checkbox", { name: "Lê An" }).click();
  await sheet.getByRole("radio", { name: "Cao" }).click();
  await sheet.getByLabel("Điểm").fill("5");
  await button(sheet, "Lưu task").click();
  await expect(sheet).toHaveCount(0);
  await expect(card(page, "Vẽ sơ đồ mạch")).toContainText("Ưu tiên cao");
  await expect(card(page, "Vẽ sơ đồ mạch")).toContainText(/Người làm: (Trần Bình, Lê An|Lê An, Trần Bình)/);
  await expect(card(page, "Vẽ sơ đồ mạch")).toContainText("5 điểm");

  await button(page, "Thêm task vào Đang làm").click();
  await page.getByLabel("Tên task mới").fill("Mua linh kiện");
  await page.keyboard.press("Enter");
  await expect(column(page, "Đang làm").locator("[data-task]")).toHaveCount(1);
  await expect(page.getByLabel("Tên task mới")).toHaveValue("");
  await expect(page.getByLabel("Tên task mới")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Tên task mới")).toHaveCount(0);
  await expect.poll(async () => (await work()).tasks.map(({ title, status, points }) => [title, status, points])).toEqual([["Vẽ sơ đồ mạch", "todo", 5], ["Mua linh kiện", "in_progress", null]]);
});

test("a card is dragged with the mouse: to a column, to a place, and nowhere; a drag does not open it", async ({ page, browser, baseURL }) => {
  const { hub, add, work } = await scene(page, browser, baseURL!);
  for (const title of ["Một", "Hai", "Ba"]) await add(title);
  await add("Bốn", {}, "in_progress");
  await open(page, `/hubs/${hub}?tab=board`);
  const sent = writes(page);
  await drag(page, face(page, "Một"), face(page, "Bốn"), 0.2);
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Một", "Bốn"]);
  await drag(page, face(page, "Ba"), face(page, "Hai"), 0.2);
  await expect.poll(() => titles(page, "Cần làm")).toEqual(["Ba", "Hai"]);
  await drag(page, face(page, "Hai"), column(page, "Xong"));
  await expect.poll(() => titles(page, "Xong")).toEqual(["Hai"]);
  await expect.poll(async () => (await work()).tasks.map(({ title, status }) => `${title} ${status}`)).toEqual(["Ba todo", "Một in_progress", "Bốn in_progress", "Hai done"]);
  expect(sent).toHaveLength(3);
  // On its own place, off the board, and Escape.
  await drag(page, face(page, "Ba"), face(page, "Ba"), 0.6);
  await drag(page, face(page, "Ba"), page.getByRole("heading", { level: 1 }));
  await drag(page, face(page, "Ba"), column(page, "Xong"), 0.5, true);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-drop-line]")).toHaveCount(0);
  await expect.poll(() => titles(page, "Cần làm")).toEqual(["Ba"]);
  expect(sent).toHaveLength(3);
  await expect(page).toHaveURL(`/hubs/${hub}?tab=board`);
  await face(page, "Ba").click();
  await expect(panel(page, "Ba")).toBeVisible();
});

test("the keyboard and the menu do what a drag does, and say it", async ({ page, browser, baseURL }) => {
  const { hub, add } = await scene(page, browser, baseURL!);
  for (const title of ["Một", "Hai"]) await add(title);
  await add("Ba", {}, "in_progress");
  await open(page, `/hubs/${hub}?tab=board`);
  const said = page.locator("[aria-live=assertive].sr-only").first();
  await face(page, "Một").focus();
  await page.keyboard.press("Space");
  await expect(said).toHaveText("Đã nhấc “Một”. Cần làm, vị trí 1 trên 2.");
  await page.keyboard.press("ArrowRight");
  await expect(said).toHaveText("Đang làm, vị trí 1 trên 2.");
  await page.keyboard.press("ArrowDown");
  await expect(said).toHaveText("Đang làm, vị trí 2 trên 2.");
  await page.keyboard.press("Space");
  await expect(said).toHaveText("Đã thả “Một” vào Đang làm, vị trí 2 trên 2.");
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Ba", "Một"]);
  await expect(face(page, "Một")).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(said).toHaveText("Đã hủy. “Một” ở chỗ cũ.");
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Ba", "Một"]);

  await button(page, "Tùy chọn cho Một").click();
  await page.getByRole("menuitem", { name: "Lên trên cùng" }).click();
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Một", "Ba"]);
  await button(page, "Tùy chọn cho Hai").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // the first one is the next column
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Một", "Ba", "Hai"]);
  await expect(face(page, "Hai")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page, "Hai")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel(page, "Hai")).toHaveCount(0);
  await expect(face(page, "Hai")).toBeFocused();
});

test("two people: a change of the other appears, also around a drag, and a refused card goes back and says why", async ({ page, browser, baseURL }) => {
  const { a, b, hub, add, work } = await scene(page, browser, baseURL!);
  const theirs = await add("Việc của Bình", { assignees: [{ userId: b.id }] }), shared = await add("Việc chung", { assignees: [{ userId: a.id }, { userId: b.id }] });
  await add("Việc của ai cũng được");
  await listen(page, `/hubs/${hub}?tab=board`);
  await call(b, "POST", `/hub-tasks/${theirs.id}/move`, { status: "in_progress", before: null });
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Việc của Bình"]);

  // News while a card is in the air: nothing moves until it is dropped.
  await drag(page, face(page, "Việc của ai cũng được"), column(page, "Xong"), 0.5, true);
  await expect(column(page, "Xong").locator(".border-primary")).toBeVisible();
  const heard = page.waitForResponse(`**/hubs/${hub}/work`);
  await call(b, "POST", `/hub-tasks/${theirs.id}/move`, { status: "review", before: null });
  await heard;
  await expect(column(page, "Xong").locator(".border-primary")).toBeVisible();
  expect(await titles(page, "Đang làm")).toEqual(["Việc của Bình"]);
  await page.mouse.up();
  await expect.poll(() => titles(page, "Xong")).toEqual(["Việc của ai cũng được"]);
  await expect.poll(() => titles(page, "Chờ xem lại")).toEqual(["Việc của Bình"]);

  await drag(page, face(page, "Việc của Bình"), column(page, "Đang làm"));
  await expect(page.locator(".toast")).toContainText("Task này do Trần Bình làm, nên chỉ người làm mới đổi được cột.");
  await expect.poll(() => titles(page, "Chờ xem lại")).toEqual(["Việc của Bình"]);
  await button(page, "Tùy chọn cho Việc chung").click();
  await page.getByRole("menuitem", { name: "Xong", exact: true }).click();
  await expect(page.locator(".toast").last()).toContainText("Phần của Trần Bình chưa xong.");
  await expect.poll(() => titles(page, "Cần làm")).toEqual(["Việc chung"]);
  expect((await work()).tasks.find(({ id }) => id === shared.id)!.status).toBe("todo");
});

test("an answer lost while dropping: the command goes again with its key, and the card is never in two places", async ({ page, browser, baseURL }) => {
  const { hub, add, work } = await scene(page, browser, baseURL!);
  await add("Một"); await add("Hai");
  await open(page, `/hubs/${hub}?tab=board`);
  const sent = writes(page);
  let lost = false;
  await page.route("**/hub-tasks/*/move", async (route) => {
    if (lost) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await expect(card(page, "Một")).toBeVisible();
  // Every place that the card has been in, as somebody watching would see it.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const now = [...document.querySelectorAll("ul [data-task]")].filter((el) => el.textContent!.includes("Một")).map((el) => el.closest("ul")!.getAttribute("aria-label")).join("+");
      if (seen.at(-1) !== now) seen.push(now);
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await drag(page, face(page, "Một"), column(page, "Đang làm"));
  await expect.poll(() => sent.length).toBe(2);
  await page.waitForTimeout(1000);
  expect(sent[1]).toEqual(sent[0]);
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["Cần làm", "Đang làm"]);
  expect((await work()).tasks.map(({ title, status }) => `${title} ${status}`)).toEqual(["Hai todo", "Một in_progress"]);
});

test("the panel: linked, closed with Back, edited next to somebody else, thrown away and brought back", async ({ page, browser, baseURL }) => {
  const { a, b, hub, add, work } = await scene(page, browser, baseURL!);
  const task = await add("Gửi dữ liệu", { assignees: [{ userId: a.id }, { userId: b.id }], description: "Mỗi 5 giây" }, "in_progress");
  await add("Khác");
  await page.route("**/api/v1/sync/**", (route) => route.abort()); // the page does not hear of the change
  await open(page, `/hubs/${hub}?tab=board`);
  await face(page, "Khác").click();
  await face(page, "Gửi dữ liệu").click();
  const it = panel(page, "Gửi dữ liệu");
  await expect(page).toHaveURL(`/hubs/${hub}?tab=board&task=${task.id}`);
  await expect(it).toContainText("Mỗi 5 giây");
  await it.getByRole("checkbox", { name: "Tôi đã xong phần của mình" }).click();
  await expect(it).toContainText("Lê An, đã xong phần mình");
  await page.goBack();
  await expect(it).toHaveCount(0);
  await expect(page).toHaveURL(`/hubs/${hub}?tab=board`);
  await open(page, `/hubs/${hub}?tab=board&task=${task.id}`);

  await button(it, "Sửa").click();
  await it.getByLabel("Tên task").fill("Gửi dữ liệu qua MQTT");
  await it.getByLabel("Đang bị chặn vì").fill("Chưa có bo mạch");
  const { version } = (await work()).tasks.find(({ id }) => id === task.id)!;
  await call(b, "PATCH", `/hub-tasks/${task.id}`, { points: 3 }, version);
  page.once("dialog", (question) => void question.dismiss()); // not saved yet
  await button(it, "Đóng").click();
  await expect(it).toBeVisible();
  await button(it, "Lưu thay đổi").click();
  await expect(it.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(it.getByLabel("Điểm")).toHaveValue("3");
  await button(it, "Giữ nội dung của tôi").click();
  await button(it, "Lưu thay đổi").click();
  const saved = panel(page, "Gửi dữ liệu qua MQTT");
  await expect(saved).toContainText("Bị chặn vì: Chưa có bo mạch");
  await expect(card(page, "Gửi dữ liệu qua MQTT")).toContainText("Bị chặn");

  await button(saved, "Bỏ vào thùng rác").click();
  await page.getByRole("dialog", { name: "Bỏ task này vào thùng rác?" }).getByRole("button", { name: "Xóa" }).click();
  await expect(saved).toHaveCount(0);
  await expect(card(page, "Gửi dữ liệu qua MQTT")).toHaveCount(0);
  await expect(page).toHaveURL(`/hubs/${hub}?tab=board`);
  await button(page, "Tùy chọn khác").click();
  await page.getByRole("menuitem", { name: "Thùng rác" }).click();
  await button(page, "Khôi phục Gửi dữ liệu qua MQTT").click();
  await expect(page.getByText("Thùng rác trống")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(column(page, "Đang làm").locator("[data-task]")).toHaveCount(1);
  await open(page, `/hubs/${hub}?task=${hub}`);
  await expect(page.getByText("Không tìm thấy task này")).toBeVisible();
});

test("the plan: a sprint is made, filled, started and ended, and the open work goes where one says", async ({ page, browser, baseURL }) => {
  const { hub, add, work } = await scene(page, browser, baseURL!);
  await add("Trong hạn"); await add("Trễ hạn", { due: { date: addDays(today(), 40) } }); await add("Để sau");
  await open(page, `/hubs/${hub}?tab=plan`);
  const make = async (name: string) => {
    await button(page, "Tạo Sprint").first().click();
    const sheet = page.getByRole("dialog", { name: "Tạo Sprint" });
    await expect(sheet.getByLabel("Tên Sprint")).toHaveValue(name);
    await button(sheet, "Tạo Sprint").click();
    await expect(sheet).toHaveCount(0);
  };
  await make("Sprint 1");
  await drag(page, face(page, "Trong hạn"), column(page, "Sprint 1"));
  await expect.poll(() => titles(page, "Sprint 1")).toEqual(["Trong hạn"]);
  await button(page, "Tùy chọn cho Trễ hạn").click();
  await page.getByRole("menuitem", { name: "Sprint 1" }).click();
  await expect.poll(() => titles(page, "Sprint 1")).toEqual(["Trong hạn", "Trễ hạn"]);
  await expect(card(page, "Trễ hạn")).toContainText("Hạn ngoài Sprint");
  await expect(card(page, "Trong hạn")).not.toContainText("Hạn ngoài Sprint");
  await make("Sprint 2");
  await button(page, "Bắt đầu").first().click();
  await expect(page.getByText("Đang chạy,")).toBeVisible();
  await expect(button(page, "Bắt đầu")).toHaveCount(0); // one at a time

  // The board now opens with the sprint that is running.
  await page.getByRole("link", { name: "Board" }).click();
  await expect(button(page, /Đang xem: Sprint 1/)).toBeVisible();
  await expect(page.locator("[data-task]")).toHaveCount(2);
  await drag(page, face(page, "Trong hạn"), column(page, "Xong"));
  await expect.poll(() => titles(page, "Xong")).toEqual(["Trong hạn"]);
  await page.getByRole("main").getByRole("link", { name: "Kế hoạch" }).click();
  await expect(page.getByRole("region", { name: "Sprint 1" })).toContainText("1/2 task");

  await button(page, "Kết thúc").click();
  const ask = page.getByRole("dialog", { name: "Kết thúc “Sprint 1”?" });
  await expect(ask).toContainText("1 việc đã xong, 1 việc chưa xong.");
  await ask.getByRole("radio", { name: "Sprint 2" }).click();
  await button(ask, "Kết thúc Sprint").click();
  await expect.poll(() => titles(page, "Sprint 2")).toEqual(["Trễ hạn"]);
  await button(page, /Sprint đã xong/).click();
  await expect(page.getByRole("region", { name: "Sprint 1" })).toContainText("1/2 task"); // as it was at the end
  await button(page, "Tùy chọn cho Sprint 1").click();
  await page.getByRole("menuitem", { name: "Mở lại" }).click();
  await expect(page.getByText("Đang chạy,")).toBeVisible();
  await button(page, "Tùy chọn cho Sprint 2").click();
  await page.getByRole("menuitem", { name: "Xóa Sprint" }).click();
  await page.getByRole("dialog", { name: "Xóa Sprint này?" }).getByRole("button", { name: "Xóa" }).click();
  await expect.poll(() => titles(page, "Backlog")).toEqual(["Để sau", "Trễ hạn"]);
  expect((await work()).sprints.map(({ name, state }) => [name, state])).toEqual([["Sprint 1", "active"]]);
});

test("the filters and the list are in the address", async ({ page, browser, baseURL }) => {
  const { a, hub, add } = await scene(page, browser, baseURL!);
  await add("Của An", { assignees: [{ userId: a.id }], priority: "high" }); await add("Chưa ai nhận");
  await open(page, `/hubs/${hub}?tab=board`);
  await button(page, "Lọc").click();
  await page.getByRole("checkbox", { name: "Lê An" }).click();
  await expect(card(page, "Chưa ai nhận")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`/hubs/${hub}?tab=board&who=${a.id}`);
  await button(page, "Xem dạng danh sách").click();
  await expect(page.getByRole("region", { name: "Danh sách task" })).toContainText("Của An");
  await page.reload();
  await expect(card(page, "Của An")).toBeVisible();
  await expect(card(page, "Chưa ai nhận")).toHaveCount(0);
  await button(page, "Xem dạng danh sách").click();
  await open(page, `/hubs/${hub}?priority=low`);
  await expect(page.getByText("Không có task nào khớp")).toBeVisible();
  await button(page, "Bỏ lọc").click();
  await expect(page.locator("[data-task]")).toHaveCount(2);
});

test("on a phone: one column at a time, a swipe scrolls, a finger that rests lifts the card", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const { hub, add } = await scene(page, browser, baseURL!);
  const long = "Đo ".repeat(66).trim() + "ab"; // 199 characters
  await add(long);
  for (let i = 1; i <= 7; i++) await add(`Việc ${i}`);
  await add("Đang chạy thử", {}, "in_progress");
  await open(page, `/hubs/${hub}?tab=board`);
  await expect(page.getByRole("radio", { name: /Cần làm\s*8/ })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  const cdp = await context.newCDPSession(page), scroller = column(page, "Cần làm").locator("..");
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const at = async (title: string) => { const box = (await face(page, title).boundingBox())!; return { x: box.x + 60, y: box.y + box.height / 2 }; };
  const first = await at("Việc 1");
  await touch("touchStart", first.x, first.y);
  for (let i = 1; i <= 8; i++) await touch("touchMove", first.x, first.y - i * 12);
  await touch("touchEnd");
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop + scrollY)).toBeGreaterThan(30);
  await expect(page.locator("[data-drop-line]")).toHaveCount(0);
  await page.waitForTimeout(600);

  // At the top of the column: near its lower edge a lifted card scrolls the list, and then other cards lie under the finger.
  await scroller.evaluate((el) => { window.scrollTo(0, 220); el.scrollTop = el.querySelectorAll<HTMLElement>("[data-task]")[1]!.offsetTop; });
  await page.waitForTimeout(200);
  const start = await at("Việc 1"), end = await at("Việc 2");
  await touch("touchStart", start.x, start.y);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 8; i++) await touch("touchMove", start.x, start.y + ((end.y + 30 - start.y) * i) / 8);
  await expect(page.locator("[data-drop-line]")).toBeVisible();
  await touch("touchEnd");
  await expect.poll(async () => (await titles(page, "Cần làm")).slice(1, 3)).toEqual(["Việc 2", "Việc 1"]);

  await page.getByRole("radio", { name: /Đang làm/ }).tap();
  await expect(card(page, "Đang chạy thử")).toBeVisible();
  await expect(card(page, "Việc 1")).toHaveCount(0);
  await face(page, "Đang chạy thử").tap();
  await expect(panel(page, "Đang chạy thử")).toBeVisible();
  await expect(page.locator(".shell")).toHaveAttribute("inert", "");
  await button(panel(page, "Đang chạy thử"), "Đóng").tap();
  await expect(page.locator(".shell")).not.toHaveAttribute("inert", "");
  await context.close();
});

test("two hundred cards in one column still drag, and the page does not grow", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const { hub, add, work } = await scene(page, browser, baseURL!);
  await add("Thẻ đầu");
  for (let i = 0; i < 20; i++) await Promise.all(Array.from({ length: 10 }, (_, k) => add(`Thẻ ${i * 10 + k}`)));
  await open(page, `/hubs/${hub}?tab=board`);
  await expect(page.locator("[data-task]")).toHaveCount(201);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
  await drag(page, face(page, "Thẻ đầu"), column(page, "Đang làm"));
  await expect.poll(() => titles(page, "Đang làm")).toEqual(["Thẻ đầu"]);
  await expect.poll(async () => (await work()).tasks.filter(({ status }) => status === "in_progress").length).toBe(1);
});

/** A group half way through its second sprint, with every kind of mark on a card. */
async function realistic(browser: Browser, baseURL: string) {
  const crowd = await people(browser, baseURL, ["Lê Minh An", "Trần Thảo Vy", "Phạm Quốc Huy", "Đỗ Gia Linh"]) as [Person, Person, Person, Person];
  const [an, vy, huy, linh] = crowd, day = today(), who = (...list: Person[]) => list.map(({ id }, i) => ({ userId: id, isPrimary: i === 0 }));
  const { id: hub } = await hubOf(crowd, "Đồ án Nhúng K68", { description: "Trạm đo nhiệt độ và độ ẩm" });
  const sprint = (name: string, goal: string, from: number, to: number) => call<SprintDTO>(an, "POST", `/hubs/${hub}/sprints`, { name, goal, startOn: addDays(day, from), endOn: addDays(day, to) });
  const add = async (title: string, more: object, by: Person = an, status?: string) => {
    const task = await call<HubTaskDTO>(an, "POST", `/hubs/${hub}/tasks`, { title, ...more });
    return status ? call<HubTaskDTO>(by, "POST", `/hub-tasks/${task.id}/move`, { status, before: null }) : task;
  };
  const due = (days: number) => ({ date: addDays(day, days) });
  const one = await sprint("Sprint 1: Chọn linh kiện", "Chốt danh sách linh kiện và đặt mua.", -20, -7);
  await add("Lập danh sách linh kiện", { sprintId: one.id, points: 2, assignees: who(huy) }, huy, "done");
  await add("So sánh cảm biến DHT11 và DHT22", { sprintId: one.id, points: 3, assignees: who(vy) }, vy, "done");
  await call(an, "POST", `/sprints/${one.id}/start`);
  await call(an, "POST", `/sprints/${one.id}/complete`, { moveTo: null });
  const two = await sprint("Sprint 2: Đọc cảm biến và gửi dữ liệu", "Bo mạch đọc được nhiệt độ, độ ẩm và gửi lên máy chủ.", -6, 7);
  await call(an, "POST", `/sprints/${two.id}/start`);
  await add("Viết phần mở đầu báo cáo", { sprintId: two.id, due: due(4), points: 2, assignees: who(linh) });
  await add("Vẽ sơ đồ mạch", { sprintId: two.id, due: due(12), points: 3, assignees: who(huy) });
  await add("Chọn hộp đựng", { sprintId: two.id, priority: "low" });
  const mqtt = await add("Gửi dữ liệu qua MQTT", { sprintId: two.id, due: due(3), points: 5, priority: "high", estimatedMin: 360, assignees: who(an, vy), description: "Gửi nhiệt độ và độ ẩm mỗi 5 giây.\nMất mạng thì giữ lại, có mạng thì gửi bù." }, an, "in_progress");
  const buy = await add("Mua linh kiện còn thiếu", { sprintId: two.id, points: 1, assignees: who(huy) }, huy, "in_progress");
  await call(huy, "PATCH", `/hub-tasks/${buy.id}`, { due: due(-2), blockedReason: "Cửa hàng hết ESP32, thứ Năm mới có" }, buy.version);
  await add("Đọc cảm biến DHT22", { sprintId: two.id, due: due(2), points: 3, assignees: who(vy) }, vy, "review");
  await add("Cài FreeRTOS lên bo mạch", { sprintId: two.id, due: due(-4), points: 3, assignees: who(an) }, an, "done");
  await add("Chia việc Sprint 2", { sprintId: two.id, due: due(-6), points: 1 }, an, "done");
  const three = await sprint("Sprint 3: Báo cáo", "Bản nháp báo cáo đủ các phần.", 8, 21);
  await add("Viết phần thiết kế phần cứng", { sprintId: three.id, points: 5, due: due(15), assignees: who(huy, linh) });
  for (const [title, more] of [["Vẽ biểu đồ trên trang web", { points: 5 }], ["Đo dòng tiêu thụ khi ngủ", { priority: "high", assignees: who(huy) }], ["Quay video giới thiệu", { priority: "low" }], ["Chuẩn bị câu hỏi phản biện", { due: due(30) }]] as const) await add(title, more);
  return { an, hub, mqtt };
}

// One test per size: after some hundred screenshots in one tab Chrome itself crashes.
for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`every screen of the board is readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const { an, hub, mqtt } = await realistic(browser, baseURL!);
    await call(an, "POST", "/notifications/read", {});
    await page.context().addCookies(await an.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const size = { width, height: width === 360 ? 780 : width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    const at = (query: string) => open(page, `/hubs/${hub}?${query}`), shown = () => expect(card(page, "Vẽ sơ đồ mạch")).toBeVisible();
    const screens: [string, () => Promise<unknown>, string?][] = [
      ["board", async () => { await at("tab=board"); await shown(); }],
      ["list", async () => { await at("view=list"); await shown(); }],
      ["plan", async () => { await at("tab=plan"); await shown(); }],
      ["panel", async () => { await at(`task=${mqtt.id}`); await expect(panel(page, "Gửi dữ liệu qua MQTT")).toContainText("6 giờ"); }, "[role=dialog]"],
      ["panel-edit", async () => { await button(panel(page, "Gửi dữ liệu qua MQTT"), "Sửa").click(); }, "[role=dialog]"],
      ["add", async () => { await at("tab=board"); await button(page, "Thêm task").click(); }, "[role=dialog]"],
      ["filter", async () => { await at("tab=board"); await shown(); await button(page, "Lọc").click(); }, "[role=dialog]"],
      ["move-menu", async () => { await at("tab=board"); await button(page, "Tùy chọn cho Vẽ sơ đồ mạch").click(); }, "[role=menu]"],
      ["complete", async () => { await at("tab=plan"); await button(page, "Kết thúc").click(); }, "[role=dialog]"],
      ["empty", async () => { await at("sprint=backlog&who=none&priority=high"); await expect(page.getByText("Không có task nào khớp")).toBeVisible(); }],
    ];
    const wrong: string[] = []; // all of them at once, as one run takes minutes
    for (const [name, show, scope] of screens) {
      await show();
      await page.waitForTimeout(400);
      if (width === 360 || width === 390 || width === 1440) await page.screenshot({ path: `docs/screenshots/hub-board/${name}-${width}-${colorScheme}.png` });
      if (width === 390) continue;
      if (name === "panel-edit" || name === "add") await page.setViewportSize({ width, height: 2200 }); // the whole form at once
      // A menu hides the rest of the page from assistive technology, so axe has no page to judge.
      const check = scope === "[role=menu]" ? contrastOnPage(page, scope).then((found) => expect(tooLow(found, name)).toEqual([])) : looksRight(page, `${name} ${width}`, scope);
      await check.catch((error) => wrong.push(`${name} ${width}: ${error}`));
      await page.setViewportSize(size);
    }
    expect(wrong).toEqual([]);
  });
}
