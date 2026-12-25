import { expect, test, type Browser, type Locator, type Page, type Request } from "@playwright/test";
import sharp from "sharp";
import type { MilestoneDTO, SprintDTO, WorkDTO, HubTaskDTO } from "../../src/modules/hub-tasks/domain";
import type { HubDTO } from "../../src/modules/hubs/domain";
import { addDays, dayLabel, localParts } from "../../src/shared/time/local";
import { removeUsers } from "../integration/helpers";
import { contrastOnPage, tooLow } from "./contrast";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open } from "./shell";

// Runs on the production build with the real API. The accounts and their hubs are made here and removed at the end.
test.afterAll(removeUsers);

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true }).first();
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const toast = (page: Page) => page.locator(".toast");
const today = () => localParts(Date.now(), "Asia/Ho_Chi_Minh").date;
const TILE = 'button[aria-label="Đổi biểu tượng của nhóm"]';

/** A drawing that is easy to know again in the pictures. */
const drawing = (color = "rgb(20, 120, 90)") => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="${color}"/><circle cx="320" cy="240" r="150" fill="gold"/><rect x="290" y="60" width="60" height="360" fill="white"/></svg>`)).png().toBuffer();
const png = async (name = "nhom.png", color?: string) => ({ name, mimeType: "image/png", buffer: await drawing(color) });

async function pair(page: Page, browser: Browser, baseURL: string, more = {}) {
  const [a, b] = await people(browser, baseURL, ["Lê An", "Trần Bình"]) as [Person, Person];
  const { id } = await hubOf([a, b], "Đồ án Nhúng K68", more);
  await page.context().addCookies(await a.context.cookies());
  return { a, b, id, hub: () => call<HubDTO>(a, "GET", `/hubs/${id}`), milestone: (title: string, days: number) => call<MilestoneDTO>(a, "POST", `/hubs/${id}/milestones`, { title, dueOn: addDays(today(), days) }) };
}
/** A hub in the middle of its second sprint. */
async function busyHub(crowd: Person[]) {
  const [a, b, c] = crowd as [Person, Person, Person], { id } = await hubOf(crowd, "Đồ án Nhúng K68", { icon: "circuit" });
  const { id: sprintId } = await call<SprintDTO>(a, "POST", `/hubs/${id}/sprints`, { name: "Sprint 2: Đọc cảm biến và gửi dữ liệu", goal: "Mạch gửi được nhiệt độ lên máy chủ.", startOn: addDays(today(), -9), endOn: addDays(today(), 5) });
  const add = async (who: Person | null, title: string, status?: string, more = {}) => {
    const task = await call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title, sprintId, ...(who && { assignees: [{ userId: who.id }] }), ...more });
    if (status) await call(who!, "POST", `/hub-tasks/${task.id}/move`, { status });
    return task;
  };
  await add(a, "Chọn linh kiện", "done");
  await add(b, "Hàn mạch nguồn", "done");
  await add(b, "Vẽ vỏ hộp", "in_progress", { due: { date: addDays(today(), -2), time: "20:00" } });
  await add(c, "Vẽ sơ đồ mạch", "in_progress");
  const due = await add(a, "Đọc cảm biến DHT22", undefined, { due: { date: addDays(today(), 3), time: "23:59" } });
  await add(null, "Viết báo cáo", undefined, { sprintId: null });
  await call(a, "POST", `/sprints/${sprintId}/start`);
  await call(a, "POST", `/hub-tasks/${due.id}/move`, { status: "review" });
  const milestone = (title: string, days: number) => call<MilestoneDTO>(a, "POST", `/hubs/${id}/milestones`, { title, dueOn: addDays(today(), days) });
  await milestone("Nộp báo cáo giữa kỳ", 6);
  await milestone("Chạy thử trên mạch", -1);
  const { id: old, version } = await milestone("Chốt đề tài", -20);
  await call(b, "PATCH", `/milestones/${old}`, { done: true }, version);
  return { id, due };
}

test("the icon: chosen with the keyboard, saved for everybody, and shown wherever the hub is", async ({ page, browser, baseURL }) => {
  const { id, hub } = await pair(page, browser, baseURL!);
  await open(page, `/hubs/${id}`);
  await page.locator(TILE).focus();
  await page.keyboard.press("Enter");
  const sheet = dialog(page, "Biểu tượng của nhóm");
  await expect(sheet.getByRole("radiogroup", { name: /^Biểu tượng có sẵn/ }).getByRole("radio")).toHaveCount(16);
  await expect(sheet.getByRole("radiogroup", { name: /^Màu/ }).getByRole("radio")).toHaveCount(12);
  await expect(button(sheet, "Dùng chữ cái đầu")).toHaveCount(0); // it is the letter already
  const sent = writes(page);
  await sheet.getByRole("radio", { name: "Mạch điện" }).focus();
  await page.keyboard.down("ArrowRight"); // Radix chooses while the key is down
  await expect(sheet.getByRole("radio", { name: "Vi xử lý" })).toBeChecked();
  await page.keyboard.up("ArrowRight");
  await sheet.getByRole("radio", { name: "Xanh ngọc" }).click();
  await button(sheet, "Lưu cho cả nhóm").click();
  await expect(toast(page)).toContainText("Đã đổi biểu tượng của nhóm");
  expect(sent).toMatchObject([{ method: "PATCH", body: { icon: "cpu", color: "grades" }, version: '"1"' }]);
  await expect(page.locator(`${TILE} .lucide-cpu`)).toBeVisible();
  await expect(page.locator(TILE)).toBeFocused();

  await open(page, "/hubs");
  await expect(page.getByRole("link", { name: /Đồ án Nhúng/ }).locator(".lucide-cpu")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("do an nhung");
  await expect(page.getByRole("option", { name: "Đồ án Nhúng K68" }).locator(".lucide-cpu")).toBeVisible();

  await open(page, `/hubs/${id}`);
  await page.locator(TILE).click();
  await button(sheet, "Dùng chữ cái đầu").click();
  await button(sheet, "Lưu cho cả nhóm").click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(TILE)).toContainText("Đ");
  expect(await hub()).toMatchObject({ icon: null, avatarTag: null, color: "grades" });
});

test("a picture: seen before it is sent, sent as it is, shown to the others, and taken away", async ({ page, browser, baseURL }) => {
  const { a, b, id, hub } = await pair(page, browser, baseURL!, { icon: "rocket" });
  await open(page, `/hubs/${id}`);
  await page.locator(TILE).click();
  const sheet = dialog(page, "Biểu tượng của nhóm"), sent: Request[] = [];
  page.on("request", (request) => { if (["PUT", "PATCH", "DELETE"].includes(request.method())) sent.push(request); });
  const picture = await png();
  await sheet.locator("input[type=file]").setInputFiles(picture);
  await expect(sheet.getByRole("status")).toHaveText("Ảnh mới: nhom.png");
  await expect(sheet.locator("img[src^='blob:']")).toBeVisible();
  expect(sent).toHaveLength(0);
  await sheet.getByRole("radio", { name: "Xanh ngọc" }).click();

  // Both answers are lost once; pressing again does nothing twice.
  for (const method of ["PUT", "PATCH"]) {
    let lost = false;
    await page.route(method === "PUT" ? `**/hubs/${id}/avatar` : `**/hubs/${id}`, async (route) => {
      if (lost || route.request().method() !== method) return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort();
    });
  }
  const save = button(sheet, "Lưu cho cả nhóm");
  for (const count of [1, 3]) {
    await save.click();
    await expect(sheet.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
    await expect.poll(() => sent.length).toBe(count);
  }
  await save.click();
  await expect(sheet).toHaveCount(0);
  expect(sent.map((request) => request.method())).toEqual(["PUT", "PUT", "PATCH", "PUT", "PATCH"]);
  expect(new Set(sent.map((request) => request.headers()["idempotency-key"])).size).toBe(2);
  expect(sent[0]!.postDataBuffer()!.equals(picture.buffer)).toBe(true);
  const saved = await hub();
  expect(saved).toMatchObject({ icon: "rocket", color: "grades", version: 3 });
  expect(saved.avatarTag).not.toBeNull();
  const shown = page.locator(`${TILE} img`);
  await expect(shown).toHaveAttribute("src", `/api/v1/hubs/${id}/avatar?v=${saved.avatarTag}`);
  await expect(shown).toHaveAttribute("alt", "");
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);

  const other = await b.context.newPage();
  await open(other, "/hubs");
  await expect.poll(() => other.locator("main img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(256);
  await other.close();

  // An icon takes the place of the picture.
  await page.locator(TILE).click();
  await sheet.getByRole("radio", { name: "Cúp" }).click();
  await save.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(`${TILE} .lucide-trophy`)).toBeVisible();
  expect(await call<HubDTO>(a, "GET", `/hubs/${id}`)).toMatchObject({ icon: "trophy", avatarTag: null });
});

test("a picture that is refused says why, and the choice stays", async ({ page, browser, baseURL }) => {
  const { b, id, hub } = await pair(page, browser, baseURL!);
  await page.route("**/api/v1/sync/**", (route) => route.abort()); // the page does not hear of the change below
  await open(page, `/hubs/${id}`);
  await page.locator(TILE).click();
  const sheet = dialog(page, "Biểu tượng của nhóm"), input = sheet.locator("input[type=file]"), save = button(sheet, "Lưu cho cả nhóm");
  const alert = (text: string) => sheet.getByRole("alert").filter({ hasText: text });
  await input.setInputFiles({ name: "to.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(alert("Ảnh lớn quá 5 MB")).toBeVisible();
  await expect(save).toBeDisabled();
  await input.setInputFiles({ name: "chu.png", mimeType: "image/png", buffer: Buffer.from("không phải ảnh") });
  await expect(alert("Không đọc được ảnh này")).toBeVisible();
  await input.setInputFiles({ name: "hinh.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
  await expect(alert("Không đọc được ảnh này")).toBeVisible();

  await input.setInputFiles(await png());
  await expect(sheet.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  await page.route(`**/hubs/${id}/avatar`, (route) => route.fulfill({ status: 429, json: { error: { code: "RATE_LIMITED" } } }), { times: 1 });
  await save.click();
  await expect(alert("Đợi vài giây rồi bấm lưu lại")).toBeVisible();

  await call(b, "PATCH", `/hubs/${id}`, { name: "Đồ án Nhúng" }, 1);
  await save.click();
  await expect(alert("Dữ liệu đã đổi ở nơi khác")).toBeVisible();
  await expect(sheet.locator("img[src^='blob:']")).toBeVisible();
  await button(sheet, "Giữ nội dung của tôi").click();
  await save.click();
  await expect(sheet).toHaveCount(0);
  expect(await hub()).toMatchObject({ name: "Đồ án Nhúng", avatarTag: expect.any(String), version: 3 });
});

test("a hub without tasks says what to do first, and shows no zeros", async ({ page, browser, baseURL }) => {
  const [a] = await people(browser, baseURL!, ["Lê An"]);
  const { id } = await call<HubDTO>(a!, "POST", "/hubs", { name: "Ôn thi", color: "tasks" });
  await page.context().addCookies(await a!.context.cookies());
  await open(page, `/hubs/${id}`);
  await expect(page.getByRole("navigation", { name: "Mục của Hub" }).getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
  const steps = part(page, "Bắt đầu từ đâu?");
  await expect(steps).toBeVisible();
  await expect(page.getByText("Quá hạn")).toHaveCount(0);
  await expect(page.getByText("Phần việc của từng người")).toHaveCount(0);
  await button(steps, "Gửi lời mời").click();
  await expect(dialog(page, "Mời vào nhóm")).toBeVisible();
  await page.keyboard.press("Escape");
  await button(steps, "Chọn").click();
  await dialog(page, "Biểu tượng của nhóm").getByRole("radio", { name: "Sách" }).click();
  await button(page, "Lưu cho cả nhóm").click();
  await expect(steps).toContainText("Đã chọn");
  await button(steps, "Thêm task").click();
  await page.getByLabel("Tên task").fill("Đọc chương 1");
  await page.keyboard.press("Enter");
  await expect(steps).toHaveCount(0);
  await expect(part(page, "Việc của nhóm").getByRole("progressbar", { name: "Đã xong" })).toHaveAttribute("aria-valuetext", "0/1 task");
});

test("the numbers are those of the hub, and follow what the others do", async ({ page, browser, baseURL }) => {
  const crowd = await people(browser, baseURL!, ["Lê An", "Trần Bình", "Ngô Cường"]), { id, due } = await busyHub(crowd);
  await page.context().addCookies(await crowd[0]!.context.cookies());
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, `/hubs/${id}`);
  await listening;
  const now = part(page, "Sprint 2: Đọc cảm biến và gửi dữ liệu"), load = part(page, "Phần việc của từng người");
  await expect(now).toContainText("Còn 5 ngày");
  await expect(now.getByRole("progressbar", { name: "Tiến độ Sprint" })).toHaveAttribute("aria-valuetext", "2/5 task");
  await expect(now).toContainText("2/6 task đã xong");
  const tile = (name: string) => now.locator("dl > div").filter({ hasText: name }).locator("dd");
  await expect(tile("Đang làm")).toHaveText("2");
  await expect(tile("Chờ xem lại")).toHaveText("1");
  await expect(tile("Quá hạn")).toHaveText("1");
  for (const [name, text] of [["Lê An (bạn)", "1/2 task"], ["Trần Bình", "1/2 task"], ["Ngô Cường", "0/1 task"]]) await expect(load.getByRole("progressbar", { name })).toHaveAttribute("aria-valuetext", text!);
  const soon = part(page, "Sắp tới");
  await expect(soon.getByRole("listitem")).toHaveCount(2);
  await expect(soon.getByRole("link")).toHaveAttribute("href", `/hubs/${id}?tab=board&task=${due.id}`);
  await expect(soon.getByRole("link")).toContainText(`Hạn task: ${dayLabel(addDays(today(), 3), today())}, 23:59`);
  await expect(part(page, "Vừa diễn ra").getByRole("listitem")).toHaveCount(8);

  await soon.getByRole("link").click(); // the board, with the task beside it
  await expect(dialog(page, "Đọc cảm biến DHT22")).toBeVisible();
  await expect(page.locator("[data-task]").filter({ hasText: "Vẽ vỏ hộp" })).toBeVisible();
  await page.goBack();
  await expect(tile("Đang làm")).toHaveText("2");

  await call(crowd[2]!, "POST", `/hubs/${id}/leave`);
  await expect(load.getByRole("listitem")).toHaveCount(2);
  await expect(part(page, "Vừa diễn ra")).toContainText("Ngô Cường không còn làm “Vẽ sơ đồ mạch”");
  await part(page, "Vừa diễn ra").getByRole("link", { name: "Xem nhật ký" }).click();
  await expect(page).toHaveURL(`/hubs/${id}?tab=activity`);
});

test("a milestone: added once, edited against somebody else, finished, brought back and deleted", async ({ page, browser, baseURL }) => {
  const { a, b, id } = await pair(page, browser, baseURL!);
  await page.route("**/api/v1/sync/**", (route) => route.abort());
  await open(page, `/hubs/${id}`);
  const box = part(page, "Mốc"), sent = writes(page), list = async () => (await call<WorkDTO>(a, "GET", `/hubs/${id}/work`)).milestones;
  await button(box, "Thêm mốc").click();
  let sheet = dialog(page, "Thêm mốc");
  await sheet.getByLabel("Tên mốc").press("Enter");
  await expect(sheet.getByLabel("Tên mốc")).toHaveAccessibleDescription("Nhập tên mốc.");
  await expect(sheet.getByLabel("Ngày", { exact: true })).toHaveAccessibleDescription("Chọn ngày.");
  await sheet.getByLabel("Tên mốc").fill("Nộp báo cáo");
  await sheet.getByLabel("Ngày", { exact: true }).fill(addDays(today(), 6).split("-").reverse().join("/"));
  let lost = false;
  await page.route(`**/hubs/${id}/milestones`, async (route) => {
    if (lost) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await button(sheet, "Thêm mốc").click();
  await expect(sheet.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await button(sheet, "Thêm mốc").click();
  await expect(box.getByRole("checkbox", { name: /Nộp báo cáo/ })).toBeVisible();
  expect(sent[1]).toEqual(sent[0]);
  const [made, ...more] = await list();
  expect(more).toEqual([]);
  await expect(part(page, "Sắp tới")).toContainText("Nộp báo cáo");

  await button(box, "Tùy chọn cho mốc Nộp báo cáo").click();
  await page.getByRole("menuitem", { name: "Sửa" }).click();
  sheet = dialog(page, "Sửa mốc");
  await sheet.getByLabel("Tên mốc").fill("Nộp báo cáo giữa kỳ");
  await call(b, "PATCH", `/milestones/${made!.id}`, { dueOn: addDays(today(), 7) }, made!.version);
  await button(sheet, "Lưu thay đổi").click();
  await expect(sheet.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await button(sheet, "Giữ nội dung của tôi").click();
  await button(sheet, "Lưu thay đổi").click();
  await expect(sheet).toHaveCount(0);
  await expect(box.getByRole("checkbox", { name: /Nộp báo cáo giữa kỳ/ })).toBeVisible();
  expect(await list()).toMatchObject([{ title: "Nộp báo cáo giữa kỳ", dueOn: addDays(today(), 7) }]);

  // Somebody else was quicker: told, and the next try goes through.
  const [now] = await list();
  await call(b, "PATCH", `/milestones/${now!.id}`, { title: "Nộp báo cáo" }, now!.version);
  const tick = box.getByRole("checkbox", { name: /Nộp báo cáo/ });
  await tick.focus();
  await page.keyboard.press("Space");
  await expect(toast(page).filter({ hasText: "Mốc này vừa được sửa ở nơi khác" })).toBeVisible();
  await expect(box.getByRole("checkbox", { name: /^Nộp báo cáo ?,/ })).not.toBeChecked();
  await tick.focus();
  await page.keyboard.press("Space");
  await expect(box).toContainText("Mọi mốc đều đã xong.");
  await expect.poll(() => box.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await button(box, "Đã xong (1)").click();
  await expect(tick).toBeChecked();
  await button(toast(page), "Hoàn tác").click();
  await expect(box.getByRole("button", { name: /^Đã xong/ })).toHaveCount(0);
  await expect(tick).not.toBeChecked();

  await button(box, "Tùy chọn cho mốc Nộp báo cáo").click();
  await page.getByRole("menuitem", { name: "Xóa" }).click();
  await button(dialog(page, "Xóa mốc “Nộp báo cáo”?"), "Xóa").click();
  await expect(box).toContainText("Chưa có mốc nào.");
  expect(await list()).toEqual([]);
});

test("what cannot be loaded says so and can be tried again", async ({ page, browser, baseURL }) => {
  const { id } = await pair(page, browser, baseURL!);
  await page.route(`**/hubs/${id}/overview`, (route) => route.fulfill({ status: 404, json: { error: { code: "INTERNAL" } } }));
  await page.route(`**/hubs/${id}/work`, (route) => route.fulfill({ status: 404, json: { error: { code: "INTERNAL" } } }));
  await open(page, `/hubs/${id}`);
  await expect(page.getByText("Chưa tải được tổng quan")).toBeVisible();
  await page.unroute(`**/hubs/${id}/overview`);
  await button(page, "Thử lại").click();
  await expect(page.getByText("Bắt đầu từ đâu?")).toBeVisible();
  await expect(page.getByText("Chưa tải được mốc")).toBeVisible();
  await page.unroute(`**/hubs/${id}/work`);
  await button(page, "Thử lại").click();
  await expect(page.getByText("Chưa có mốc nào.", { exact: false })).toBeVisible();
});

// One test per size: after some hundred screenshots in one tab Chrome itself crashes.
for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`every screen is readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const crowd = await people(browser, baseURL!, ["Nguyễn Minh An", "Trần Thảo Vy", "Lê Quốc Huy", "Phạm Gia Linh"]);
    const { id } = await busyHub(crowd), [a, b] = crowd as [Person, Person];
    const { id: fresh } = await hubOf([a, b], "Câu lạc bộ Robot, đội cơ khí và đội điện tử khóa 2026", { color: "tasks" });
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
      await page.screenshot({ path: `docs/screenshots/hub-overview/${name}-${wide}-${colorScheme}.png` });
      await size(width);
    };
    await size(width);
    await open(page, `/hubs/${id}`);
    await expect(page.getByRole("progressbar", { name: "Tiến độ Sprint" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Trần Thảo Vy" })).toBeVisible();
    await button(page, "Đã xong (1)").click();
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); // the click scrolled to its button
    await shot("tong-quan");
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await shot("tong-quan-cuoi");
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await check(`overview ${width}`);

    await page.locator(TILE).click();
    const sheet = dialog(page, "Biểu tượng của nhóm");
    await shot("bieu-tuong");
    await check(`icons ${width}`, "[role=dialog]");
    await sheet.locator("input[type=file]").setInputFiles(await png());
    await expect(sheet.locator("img")).toBeVisible();
    await shot("bieu-tuong-anh");
    await check(`icons with a picture ${width}`, "[role=dialog]");
    await button(sheet, "Lưu cho cả nhóm").click();
    await expect(sheet).toHaveCount(0);
    await toast(page).getByRole("button").click(); // closes it: it lies over the sheet that opens next
    await expect(toast(page)).toHaveCount(0);
    await button(page, "Thêm mốc").click();
    await shot("them-moc");
    await check(`milestone ${width}`, "[role=dialog]");

    await open(page, `/hubs/${fresh}`);
    await expect(page.getByText("Chưa có mốc nào.", { exact: false })).toBeVisible();
    await shot("chua-co-task");
    await check(`first steps ${width}`);
    await button(page, "Chuyển nhóm").click();
    await shot("chuyen-nhom");
    // A menu hides the rest of the page from assistive technology, so axe has no page to judge.
    wrong.push(...tooLow(await contrastOnPage(page, "[role=menu]"), `switcher ${width}`));
    expect(wrong).toEqual([]);
  });
}
