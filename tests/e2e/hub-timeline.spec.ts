import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import type { HubTaskDTO, WorkDTO } from "../../src/modules/hub-tasks/domain";
import { spanText } from "../../src/modules/hub-tasks/plan";
import type { HubDTO } from "../../src/modules/hubs/domain";
import { showDate } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";
import { inDays, planned, term, today } from "./term";

test.afterAll(removeUsers);

const DAY = 40; // px of a day in the week view
const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const row = (page: Page | Locator, title: string) => page.locator("[data-task]").filter({ hasText: title });
const bar = (page: Page, title: string) => button(page, new RegExp(`^Đổi ngày dự kiến của ${title}:`));
const sheet = (page: Page) => page.getByRole("dialog", { name: "Ngày dự kiến" });
const toast = (page: Page) => page.locator(".toast");
const written = (from: number, to: number) => spanText({ startOn: inDays(from), endOn: inDays(to) }, today());

async function scene(page: Page, browser: Browser, baseURL: string) {
  const [a, b] = await people(browser, baseURL, ["Lê An", "Trần Bình"]) as [Person, Person];
  const { id } = await hubOf([a, b], "Đồ án Nhúng K68");
  await page.context().addCookies(await a.context.cookies());
  const work = () => call<WorkDTO>(a, "GET", `/hubs/${id}/work`);
  return {
    a, b, id, path: `/hubs/${id}?tab=timeline`, work,
    add: (title: string, more = {}) => call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title, ...more }),
    of: async (title: string) => (await work()).tasks.find((task) => task.title === title)!,
  };
}
/** Drags from a point of the bar, `days` to the right. */
async function pull(page: Page, from: Locator, days: number, at = 0.5, drop = true) {
  const box = (await from.boundingBox())!, x = box.x + box.width * at, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(days) * 10, y, { steps: 2 });
  await page.mouse.move(x + days * DAY, y, { steps: 6 });
  if (drop) await page.mouse.up();
}

test("a bar is dragged: moved, made longer at its end, given up with Escape, and taken back", async ({ page, browser, baseURL }) => {
  const { add, of, path } = await scene(page, browser, baseURL!);
  await add("Hàn mạch", { planned: { start: { date: inDays(1), time: "09:00" }, end: { date: inDays(3), time: "17:30" } } });
  await open(page, path);
  const one = bar(page, "Hàn mạch"), line = page.locator("[data-today]");
  await expect(one).toHaveAccessibleName(`Đổi ngày dự kiến của Hàn mạch: ${written(1, 3)}`);
  expect(Math.round((await one.boundingBox())!.x - (await line.boundingBox())!.x)).toBe(DAY / 2 + 1);
  const start = (await of("Hàn mạch")).plannedStartAt!, sent = writes(page);
  await pull(page, one, 2);
  await expect(one).toHaveAccessibleName(`Đổi ngày dự kiến của Hàn mạch: ${written(3, 5)}`);
  await expect(toast(page)).toContainText("Đã đổi ngày dự kiến của “Hàn mạch”");
  expect(sent).toMatchObject([{ method: "PATCH", version: '"1"', body: { planned: { start: { date: inDays(3), time: "09:00" }, end: { date: inDays(5), time: "17:30" } } } }]); // the hours stay
  await expect(sheet(page)).toHaveCount(0); // a drag is no press
  await button(toast(page), "Hoàn tác").click();
  await expect(one).toHaveAccessibleName(new RegExp(written(1, 3)));
  await expect.poll(async () => (await of("Hàn mạch")).plannedStartAt).toBe(start);

  await pull(page, one.locator("[data-grip=end]"), 2);
  await expect(one).toHaveAccessibleName(new RegExp(written(1, 5)));
  await expect.poll(async () => (await of("Hàn mạch")).version).toBe(4);
  await pull(page, one.locator("[data-grip=start]"), 1);
  await expect(one).toHaveAccessibleName(new RegExp(written(2, 5)));
  await expect.poll(async () => (await of("Hàn mạch")).version).toBe(5);

  await pull(page, one, 3, 0.5, false);
  await expect(one).toHaveAccessibleName(new RegExp(written(5, 8)));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(one).toHaveAccessibleName(new RegExp(written(2, 5)));
  expect((await of("Hàn mạch")).version).toBe(5);
});

test("a drag that fails goes back and says why; a lost answer does not move twice", async ({ page, browser, baseURL }) => {
  const { a, add, of, path } = await scene(page, browser, baseURL!), { id, version } = await add("Hàn mạch", { planned: planned(1, 3) });
  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await open(page, path);
  const one = bar(page, "Hàn mạch");
  await expect(one).toBeVisible(); // the page has the first version
  await call(a, "PATCH", `/hub-tasks/${id}`, { planned: planned(2, 4) }, version);
  await pull(page, one, 5);
  await expect(toast(page)).toContainText("Chưa đổi được ngày của “Hàn mạch”");
  await expect(toast(page)).toContainText("Nội dung đã được sửa ở nơi khác");
  await expect(one).toHaveAccessibleName(new RegExp(written(2, 4))); // what the other person chose
  await page.route(`**/hub-tasks/${id}`, async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await pull(page, one, 1);
  await expect(one).toHaveAccessibleName(new RegExp(written(3, 5)));
  await expect.poll(async () => (await of("Hàn mạch")).version).toBe(3);
});

test("the form does the same with the keyboard, warns, keeps what was typed, and takes the days away", async ({ page, browser, baseURL }) => {
  const { a, add, of, path } = await scene(page, browser, baseURL!);
  const before = await add("Mua linh kiện", { planned: planned(0, 4) }), task = await add("Hàn mạch", { due: { date: inDays(5), time: "20:00" } });
  await call(a, "POST", `/hub-tasks/${task.id}/deps`, { waitsFor: before.id });
  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await open(page, path);
  const side = page.getByRole("region", { name: /^Chưa xếp ngày/ });
  await expect(side.getByRole("listitem")).toHaveCount(1);
  await button(side, "Chọn ngày dự kiến cho Hàn mạch").press("Enter");
  const from = sheet(page).getByLabel("Bắt đầu", { exact: true }), to = sheet(page).getByLabel("Kết thúc", { exact: true });
  await from.fill(showDate(inDays(3)));
  await from.press("Enter");
  await expect(to).toHaveAccessibleDescription("Chọn ngày kết thúc.");
  await to.fill(showDate(inDays(2)));
  await to.press("Enter");
  await expect(to).toHaveAccessibleDescription("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
  await to.fill(showDate(inDays(40)));
  await to.press("Enter");
  await expect(to).toHaveAccessibleDescription(/Dài tối đa 31 ngày/);
  await to.fill(showDate(inDays(6)));
  await to.blur();
  await expect(sheet(page)).toContainText(`Xong sau hạn: hạn của task là ${showDate(inDays(5))}.`);
  await expect(sheet(page)).toContainText(`Phải chờ “Mua linh kiện”, dự kiến xong ${showDate(inDays(4))}.`);
  // Somebody else has changed the task meanwhile: the days that were typed stay.
  await call(a, "PATCH", `/hub-tasks/${task.id}`, { points: 3 }, task.version);
  await button(sheet(page), "Lưu ngày").click();
  await expect(sheet(page).getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(to).toHaveValue(showDate(inDays(6)));
  await button(sheet(page), "Giữ nội dung của tôi").click();
  await button(sheet(page), "Lưu ngày").click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(bar(page, "Hàn mạch")).toHaveAccessibleName(`Đổi ngày dự kiến của Hàn mạch: ${written(3, 6)}, phải chờ Mua linh kiện`);
  await expect(side).toHaveCount(0);
  await expect(page.locator(`[data-link="${before.id} ${task.id}"]`)).toHaveCount(1);
  expect(await of("Hàn mạch")).toMatchObject({ points: 3 });

  await bar(page, "Hàn mạch").press("Enter");
  await button(sheet(page), "Bỏ ngày dự kiến").click();
  await button(sheet(page), "Lưu ngày").click();
  await expect(side.getByRole("listitem")).toHaveCount(1);
  expect(await of("Hàn mạch")).toMatchObject({ plannedStartAt: null, plannedEndAt: null });
});

test("sprints, milestones and lines stand on their days, and the zoom keeps the place", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { a, id, tasks } = await term(browser, baseURL!);
  await page.context().addCookies(await a.context.cookies());
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, `/hubs/${id}?tab=timeline`);
  const chart = page.getByRole("region", { name: "Trục thời gian" }), line = page.locator("[data-today]");
  const x = async (at: Locator) => (await at.boundingBox())!.x;
  const sprint = chart.getByRole("list", { name: "Sprint" }).getByRole("listitem").filter({ hasText: "Sprint 3" });
  await expect(sprint).toContainText("đang chạy");
  expect(Math.round((await x(sprint)) - (await x(line)))).toBe(-8 * DAY - DAY / 2 + 1);
  await expect(chart.getByRole("list", { name: "Sprint" }).getByRole("listitem")).toHaveCount(4);
  await expect(chart.getByRole("list", { name: "Mốc" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.locator("[data-link]")).toHaveCount(3);
  await expect(row(page, "Gửi dữ liệu qua MQTT")).toContainText("đang làm khi còn phải chờ việc khác");
  await expect(row(page, "Dựng máy chủ")).not.toContainText("còn phải chờ");
  await expect(line).toBeInViewport();
  await page.getByRole("radio", { name: "Tháng" }).click();
  await expect.poll(async () => Math.round((await x(sprint)) - (await x(line)))).toBe(-8 * 12 - 6 + 1);
  await chart.evaluate((el) => { el.scrollLeft = 0; });
  await button(page, "Hôm nay").click();
  await expect(line).toBeInViewport();

  await row(page, "Đọc cảm biến DHT22").getByRole("button").first().click(); // the name opens the task
  await expect(page.getByRole("dialog", { name: tasks.read.title })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(chart).toBeVisible();
});

test("a task waits for another: added, a loop explained, a warning, and taken away", async ({ page, browser, baseURL }) => {
  const { a, id, add, of } = await scene(page, browser, baseURL!);
  const one = await add("Vẽ sơ đồ"), two = await add("Hàn mạch"), three = await add("Chạy thử");
  await call(a, "POST", `/hub-tasks/${two.id}/deps`, { waitsFor: one.id });
  await call(a, "POST", `/hub-tasks/${three.id}/move`, { status: "in_progress" });
  await open(page, `/hubs/${id}?tab=timeline&task=${three.id}`);
  const panel = (name: string) => page.getByRole("dialog", { name }), deps = (name: string) => panel(name).getByRole("region", { name: "Chờ task khác" });
  await button(deps("Chạy thử"), "Thêm task phải chờ").press("Enter");
  const field = deps("Chạy thử").getByRole("combobox", { name: "Task phải xong trước" });
  await button(deps("Chạy thử"), "Thêm").click();
  await expect(field).toHaveAccessibleDescription("Chọn một task.");
  await field.fill("han mach");
  await field.press("Enter");
  await expect(field).toHaveValue("Hàn mạch");
  await button(deps("Chạy thử"), "Thêm").press("Enter");
  await expect(button(deps("Chạy thử"), /^Hàn mạch/)).toContainText("Chưa xong");
  await expect(button(deps("Chạy thử"), "Thêm task phải chờ")).toBeFocused();
  await expect(panel("Chạy thử")).toContainText("Việc này đang làm trong khi “Hàn mạch” chưa xong.");
  expect((await of("Chạy thử")).waitsFor).toEqual([two.id]);

  // Through another task: one, two and three would all wait for each other.
  await open(page, `/hubs/${id}?tab=timeline&task=${one.id}`);
  await expect(deps("Vẽ sơ đồ")).toContainText("Đang chờ task này: “Hàn mạch”.");
  await button(deps("Vẽ sơ đồ"), "Thêm task phải chờ").click();
  const other = deps("Vẽ sơ đồ").getByRole("combobox");
  await other.fill("chay thu");
  await other.press("Enter");
  await button(deps("Vẽ sơ đồ"), "Thêm").click();
  await expect(other).toHaveAccessibleDescription(/“Chạy thử” đang chờ “Hàn mạch”, và việc đó lại chờ task này\. Nếu hai bên chờ nhau thì không việc nào bắt đầu được/);
  await expect(other).toBeFocused();
  await expect(other).toHaveValue("Chạy thử");
  expect((await of("Vẽ sơ đồ")).waitsFor).toEqual([]);

  await open(page, `/hubs/${id}?tab=timeline&task=${three.id}`);
  await button(deps("Chạy thử"), "Không chờ Hàn mạch nữa").press("Enter");
  await expect(deps("Chạy thử")).toContainText("Không phải chờ việc nào.");
  await expect(deps("Chạy thử")).toBeFocused();
  await expect(panel("Chạy thử")).not.toContainText("Việc này đang làm trong khi");
  expect((await of("Chạy thử")).waitsFor).toEqual([]);
});

test("on a phone the weeks are a list, with the same form", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { a, id } = await term(browser, baseURL!);
  await page.context().addCookies(await a.context.cookies());
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, `/hubs/${id}?tab=timeline`);
  const now = page.getByRole("region", { name: /^Tuần này/ });
  await expect(now).toContainText("Sprint 3: Đọc cảm biến và gửi dữ liệu");
  await expect(row(now, "Dựng máy chủ")).toContainText(written(-3, 3));
  await expect(page.getByRole("region", { name: /^Chưa xếp ngày/ }).getByRole("listitem")).toHaveCount(3); // one came back from the second sprint
  await expect(page.getByText("Chốt đề tài")).toHaveCount(0);
  await button(now, "Chọn ngày dự kiến cho Dựng máy chủ nhận dữ liệu").click();
  await sheet(page).getByLabel("Kết thúc", { exact: true }).fill(showDate(inDays(4)));
  await button(sheet(page), "Lưu ngày").click();
  await expect(row(now, "Dựng máy chủ")).toContainText(written(-3, 4));
  const old = button(page, /^Xem \d+ tuần trước$/);
  await old.click();
  await expect(button(page, "Ẩn các tuần trước")).toHaveAttribute("aria-expanded", "true");
});

test("nothing yet, and what cannot be loaded", async ({ page, browser, baseURL }) => {
  const { id, path } = await scene(page, browser, baseURL!);
  await page.route(`**/hubs/${id}/work`, (route) => route.fulfill({ status: 404, json: { error: { code: "INTERNAL" } } }));
  await open(page, path);
  await expect(page.getByText("Chưa tải được timeline")).toBeVisible();
  await page.unroute(`**/hubs/${id}/work`);
  await button(page, "Thử lại").click();
  await expect(page.getByText("Chưa có gì trên Timeline")).toBeVisible();
  await button(page, "Thêm task đầu tiên").click();
  await page.getByLabel("Tên task").fill("Vẽ sơ đồ");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Chưa task nào có ngày dự kiến.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Chưa xếp ngày/ })).toContainText("Vẽ sơ đồ");
});

for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`the timeline is readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const { a, id, tasks } = await term(browser, baseURL!), { id: fresh } = await call<HubDTO>(a, "POST", "/hubs", { name: "Ôn thi", color: "tasks" });
    await page.context().addCookies(await a.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const wrong: string[] = [];
    const check = (where: string, scope?: string) => looksRight(page, where, scope).catch((error) => wrong.push(`${where}: ${error}`));
    const size = (w: number) => page.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
    const shot = async (name: string) => {
      if (width !== 360 && width !== 1440) return;
      const wide = width === 360 ? 390 : 1440;
      await size(wide);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `docs/screenshots/hub-timeline/${name}-${wide}-${colorScheme}.png` });
      await size(width);
    };
    await size(width);
    await open(page, `/hubs/${id}?tab=timeline`);
    await expect(page.getByText("Đọc cảm biến DHT22").first()).toBeVisible();
    if (width === 768 || width === 1024) await page.getByRole("region", { name: "Trục thời gian" }).evaluate((el) => { el.scrollLeft -= 180; }); // no bar half under the names
    await shot("timeline");
    await check(`timeline ${width}`);
    if (width >= 768) {
      await page.getByRole("radio", { name: "Tháng" }).click();
      await shot("timeline-thang");
      await check(`months ${width}`);
      await bar(page, "Gửi dữ liệu qua MQTT").click();
    } else await button(page, "Chọn ngày dự kiến cho Gửi dữ liệu qua MQTT").first().click();
    await sheet(page).getByLabel("Kết thúc", { exact: true }).fill(showDate(inDays(8)));
    await sheet(page).getByLabel("Kết thúc", { exact: true }).blur();
    await expect(sheet(page)).toContainText("Nằm ngoài Sprint 3");
    await shot("ngay-du-kien");
    await check(`planned days ${width}`, "[role=dialog]");
    await open(page, `/hubs/${id}?tab=timeline&task=${tasks.send.id}`);
    const deps = page.getByRole("region", { name: "Chờ task khác" });
    await expect(page.getByText("Việc này đang làm trong khi", { exact: false })).toBeVisible();
    await shot("task-canh-bao");
    await deps.scrollIntoViewIfNeeded();
    await button(deps, "Thêm task phải chờ").click();
    await shot("task-cho");
    await check(`dependencies ${width}`, "[role=dialog]");
    await open(page, `/hubs/${fresh}?tab=timeline`);
    await expect(page.getByText("Chưa có gì trên Timeline")).toBeVisible();
    await check(`empty timeline ${width}`);
    expect(wrong).toEqual([]);
  });
}
