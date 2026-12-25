import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { HubDTO, InviteDTO, VoteDTO } from "../../src/modules/hubs/domain";
import { admin, createUser, removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { hubOf, people, type Person } from "./people";
import { open, signIn } from "./shell";

// Runs on the production build with the real API. The accounts and their hubs are made here and removed at the end.
test.afterAll(removeUsers);

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const toast = (page: Page) => page.locator(".toast");
const option = async (page: Page, name: string | RegExp, menu = "Tùy chọn khác") => {
  await button(page, menu).click();
  await page.getByRole("menuitem", { name }).click();
};
/** The next request arrives, but its answer does not. */
const loseAnswer = async (page: Page, url: string) => {
  let lost = false;
  await page.route(url, async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
};

test("a hub is made with the keyboard, once, also after a lost answer, and opens", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/hubs");
  const sent = writes(page), form = dialog(page, "Tạo nhóm");
  await button(page, "Tạo nhóm đầu tiên").focus();
  await page.keyboard.press("Enter");
  await expect(form.getByLabel("Tên nhóm")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(form.getByLabel("Tên nhóm")).toHaveAccessibleDescription("Nhập tên nhóm.");
  await page.keyboard.type("Đồ án Web");
  await loseAnswer(page, "**/api/v1/hubs");
  await page.keyboard.press("Enter");
  await expect(form.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await form.getByLabel("Tên nhóm").press("Enter");
  await expect(page).toHaveURL(/\/hubs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đồ án Web");
  await expect(page.getByText("Bắt đầu từ đâu?")).toBeVisible();
  await page.getByRole("link", { name: "Nhóm", exact: true }).click();
  await expect(page.getByText("Bạn đang ở đây một mình.", { exact: false })).toBeVisible();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect((await call<{ items: HubDTO[] }>(page, "GET", "/hubs")).items).toHaveLength(1);
  await option(page, "Tất cả nhóm", "Chuyển nhóm");
  await page.getByRole("link", { name: /Đồ án Web/ }).click();
  await expect(page.getByRole("navigation", { name: "Mục của Hub" }).getByRole("link", { name: "Tổng quan" })).toHaveAttribute("aria-current", "page");
});

test("editing meets a change of somebody else, and the log shows the old and the new value", async ({ page, browser, baseURL }) => {
  const [a, b] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const hub = await hubOf([a!, b!]);
  await page.context().addCookies(await a!.context.cookies());
  await page.route("**/api/v1/sync/**", (route) => route.abort()); // the page does not hear of the change
  await open(page, `/hubs/${hub.id}`);
  await option(page, "Sửa thông tin");
  const form = dialog(page, "Sửa thông tin nhóm");
  await form.getByLabel("Tên nhóm").fill("Đồ án Web 2");
  await call(b!, "PATCH", `/hubs/${hub.id}`, { description: "Nộp tuần 15" }, 1);
  await button(page, "Lưu thay đổi").click();
  await expect(form.getByRole("alert").first()).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(form.getByLabel("Mô tả")).toHaveValue("Nộp tuần 15");
  await button(page, "Giữ nội dung của tôi").click();
  await button(page, "Lưu thay đổi").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đồ án Web 2");
  await page.getByRole("link", { name: "Nhóm", exact: true }).click();
  await page.getByRole("link", { name: "Nhật ký" }).click();
  await expect(page).toHaveURL(`/hubs/${hub.id}?tab=activity`);
  const log = page.getByRole("region", { name: "Nhật ký" });
  await expect(log).toContainText("Bạn đã sửa thông tin nhóm.");
  await expect(log.getByRole("listitem").first()).toContainText(/Tên: “Đồ án Web” →\s*thành “Đồ án Web 2”/);
  await expect(log).toContainText("Trần Bình đã vào nhóm.");
  await expect(log.getByRole("listitem").nth(1)).toContainText(/Mô tả: \(trống\) →\s*thành “Nộp tuần 15”/);

  // What a later release may add.
  await admin`insert into app.activity_logs (hub_id, actor_id, action, resource_type, resource_id, diff) values (${hub.id}, ${b!.id}, 'pigeon_sent', 'pigeon', ${hub.id}, '{}')`;
  await page.reload();
  await expect(log).toContainText("Trần Bình đã thực hiện một thay đổi trong nhóm.");
});

test("an invitation: made once, copied, copied by hand where the browser refuses, and revoked", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/hubs");
  const hub = await call<HubDTO>(page, "POST", "/hubs", { name: "Ôn thi", color: "tasks" });
  await open(page, `/hubs/${hub.id}`);
  await button(page, "Mời").click();
  const sheet = dialog(page, "Mời vào nhóm"), sent = writes(page);
  await expect(sheet.getByText("Chưa có lời mời nào.")).toBeVisible();
  await sheet.getByRole("radio", { name: "30 ngày" }).click();
  await loseAnswer(page, `**/hubs/${hub.id}/invites`);
  await button(page, "Tạo lời mời").click();
  await expect(sheet.getByRole("alert").filter({ hasText: "Không kết nối được" })).toBeVisible();
  await button(page, "Tạo lời mời").click();
  await expect(sheet.getByRole("status").filter({ hasText: "Đã tạo lời mời" })).toBeVisible();
  expect(sent[1]).toEqual(sent[0]);
  const [invite, ...more] = await call<InviteDTO[]>(page, "GET", `/hubs/${hub.id}/invites`);
  expect(more).toEqual([]);
  await expect(sheet.getByRole("listitem")).toContainText(/Bạn tạo\. Còn (30 ngày|29 ngày 23 giờ)/);

  await button(page, "Chép link").click();
  await expect(button(page, "Đã chép link")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/join/${invite!.code}`);
  await button(page, "Chép mã").click();
  await expect(button(page, "Đã chép mã")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(invite!.code);
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("refused")); });
  await button(page, "Chép link").click();
  const field = sheet.getByLabel("Link mời", { exact: true });
  await expect(field).toBeFocused();
  expect(await field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart!, el.selectionEnd!))).toBe(`${baseURL}/join/${invite!.code}`);

  await button(page, "Thu hồi").click();
  await dialog(page, "Thu hồi lời mời này?").getByRole("button", { name: "Thu hồi" }).click();
  await expect(sheet.getByRole("status").filter({ hasText: "Đã thu hồi" })).toBeVisible();
  await expect(sheet.getByText("Chưa có lời mời nào.")).toBeVisible();
  await open(page, `/join/${invite!.code}`);
  await expect(page.getByText("Mã mời này không dùng được")).toBeVisible();
});

test("signed out, the link asks to sign in, comes back, says what the hub is, and joins once", async ({ page, browser, baseURL }) => {
  const [a] = await people(browser, baseURL!, ["Lê An"]);
  const hub = await hubOf([a!]);
  const email = `e2e-${randomUUID()}@example.test`, password = "mat-khau-dung-1";
  await createUser({ email, password, metadata: { display_name: "Phạm Dung" } });
  await page.goto(`/join/${hub.code}`);
  await expect(page).toHaveURL(`/sign-in?next=%2Fjoin%2F${hub.code}`);
  await expect(page.locator("html.glass-frost-only, defs filter").first()).toBeAttached();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await button(page, "Đăng nhập").click();
  await expect(page).toHaveURL(`/join/${hub.code}`, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Đồ án Web" })).toBeVisible();
  await expect(page.getByText("1 thành viên")).toBeVisible();
  await button(page, "Vào nhóm").click();
  await expect(page).toHaveURL(`/hubs/${hub.id}`);
  await expect(page.getByText(/^2 thành viên/)).toBeVisible();
  await open(page, `/join/${hub.code}`);
  await expect(page.getByText("Bạn đã ở trong nhóm này.")).toBeVisible();
  expect(await call<unknown[]>(a!, "GET", `/hubs/${hub.id}/members`)).toHaveLength(2);
});

test("a code can be typed or pasted as a link, and one that cannot be right is told at once", async ({ page, browser, baseURL }) => {
  const [a] = await people(browser, baseURL!, ["Lê An"]);
  const hub = await hubOf([a!]);
  await signIn(page.context(), baseURL!);
  await open(page, "/hubs");
  await button(page, "Nhập mã mời").first().click();
  const field = dialog(page, "Nhập mã mời").getByLabel("Mã hoặc link mời");
  await field.fill("abc");
  await field.press("Enter");
  await expect(field).toHaveAccessibleDescription(/26 ký tự/);
  await field.fill(`Vào nhé: https://studyos.test/join/${hub.code}`);
  await field.press("Enter");
  await expect(page).toHaveURL(`/join/${hub.code}`);
  await expect(page.getByRole("heading", { name: "Đồ án Web" })).toBeVisible();
});

test("the tabs work by keyboard: the pressed one keeps the focus, and each starts at its top", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/hubs");
  const { id } = await call<HubDTO>(page, "POST", "/hubs", { name: "Đồ án", color: "hub" });
  await open(page, `/hubs/${id}?tab=members`);
  for (const name of ["Biểu quyết", "Nhật ký", "Thành viên"]) {
    const tab = page.getByRole("navigation", { name: "Phần của nhóm" }).getByRole("link", { name });
    await tab.focus();
    await page.keyboard.press("Enter");
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
    await expect(tab).toBeFocused();
  }
});

test("leaving: the page of the others follows, the last one is warned, and can bring the hub back", async ({ page, browser, baseURL }) => {
  const [a, b] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const hub = await hubOf([a!, b!]);
  await page.context().addCookies(await a!.context.cookies());
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, `/hubs/${hub.id}?tab=members`);
  await listening;
  await expect(page.getByRole("heading", { name: "2 thành viên" })).toBeVisible();
  await call(b!, "POST", `/hubs/${hub.id}/leave`);
  await expect(page.getByRole("heading", { name: "1 thành viên" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Không còn trong nhóm" })).toContainText("Trần Bình");
  await option(page, "Rời nhóm");
  await expect(dialog(page, /^Rời nhóm/)).toContainText("Bạn là người cuối cùng, nên rời đi thì nhóm vào thùng rác và bị xóa hẳn sau 30 ngày.");
  await button(page, "Rời và xóa nhóm").click();
  await expect(page).toHaveURL("/hubs");
  await expect(toast(page)).toContainText("Bạn đã rời nhóm “Đồ án Web”");
  await expect(page.getByRole("region", { name: "Trong thùng rác" })).toContainText("Bị xóa hẳn lúc");
  await button(page, "Khôi phục").click();
  await dialog(page, /^Khôi phục nhóm/).getByRole("button", { name: "Khôi phục" }).click();
  await expect(page).toHaveURL(`/hubs/${hub.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Đồ án Web");
});

test("losing access while the page is open is told, and so is a hub that is not there", async ({ page, browser, baseURL }) => {
  const [a, b] = await people(browser, baseURL!, ["Lê An", "Trần Bình"]);
  const hub = await hubOf([a!, b!]);
  await page.context().addCookies(await b!.context.cookies());
  const listening = page.waitForResponse("**/api/v1/sync/state");
  await open(page, `/hubs/${hub.id}`);
  await listening;
  await button(page, "Mời").click(); // also with a sheet open
  await call(b!, "POST", `/hubs/${hub.id}/leave`);
  await expect(page.getByText("Bạn không còn trong nhóm “Đồ án Web”")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open(page, `/hubs/${randomUUID()}`);
  await expect(page.getByText("Không mở được nhóm này")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Tất cả nhóm" }).last().click();
  await expect(page.getByText("Bạn chưa ở trong nhóm nào")).toBeVisible();
});

test("the command palette finds a hub", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/today");
  const hub = await call<HubDTO>(page, "POST", "/hubs", { name: "Nhóm Vật lý", color: "calendar" });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("vat ly");
  await expect(page.getByRole("group", { name: "Nhóm" }).getByRole("option", { name: "Nhóm Vật lý" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/hubs/${hub.id}`);
});

// One test per size: after some hundred screenshots in one tab Chrome itself crashes.
for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 768, 1024, 1440]) {
  test(`every screen is readable at ${width}, ${colorScheme}`, async ({ page, browser, baseURL }) => {
    test.setTimeout(300_000);
    const crowd = await people(browser, baseURL!, ["Nguyễn Thị Ánh", "Trần Bình", "Lê Văn Cường", "Phạm Dung", "Hoàng Nguyễn Phương Em"]);
    const [a, b, c, d, e] = crowd as [Person, Person, Person, Person, Person];
    const hub = await hubOf(crowd, "Đồ án Web bán sách cũ", { description: "Nộp bản nháp tuần 12, bản cuối tuần 15.\nHọp tối thứ Ba." });
    await hubOf([b, a], "Câu lạc bộ Robot, đội cơ khí và đội điện tử khóa 2026", { color: "tasks" });
    const start = (body: object) => call<VoteDTO>(b, "POST", `/hubs/${hub.id}/votes`, body);
    const no = await start({ action: "delete_hub" });
    for (const one of [c, d, e]) await call(one, "PUT", `/votes/${no.id}/ballot`, { choice: "no" });
    const out = await start({ action: "remove_member", targetUserId: e.id });
    for (const one of [c, a]) await call(one, "PUT", `/votes/${out.id}/ballot`, { choice: "yes" });
    const remove = await start({ action: "remove_member", targetUserId: c.id });
    await start({ action: "readmit_member", targetUserId: e.id });
    await call(d, "PUT", `/votes/${remove.id}/ballot`, { choice: "no" }); // two of three needed, so one no still leaves it open
    const { code } = await call<InviteDTO>(a, "POST", `/hubs/${hub.id}/invites`, {});
    const gone = await hubOf([a, b], "Nhóm cũ", { color: "exams" });
    const end = await call<VoteDTO>(b, "POST", `/hubs/${gone.id}/votes`, { action: "delete_hub" });
    await call(a, "PUT", `/votes/${end.id}/ballot`, { choice: "yes" });
    const invited = await hubOf([d], "Ôn thi Giải tích 2", { color: "grades" });

    await call(a, "POST", "/notifications/read", {}); // this is about the hub screens, not the number on the bell
    await page.context().addCookies(await a.context.cookies());
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const screens: [string, string, () => Promise<unknown>][] = [
      ["list", "/hubs", () => expect(page.getByRole("region", { name: "Trong thùng rác" })).toBeVisible()],
      ["members", `/hubs/${hub.id}?tab=members`, () => expect(button(page, "Tùy chọn cho Trần Bình")).toBeVisible()],
      ["votes", `/hubs/${hub.id}?tab=votes`, () => expect(page.getByRole("article")).toHaveCount(4)],
      ["activity", `/hubs/${hub.id}?tab=activity`, () => expect(page.getByText("Bạn đã tạo nhóm.")).toBeAttached()],
      ["trash", `/hubs/${gone.id}`, () => expect(button(page, "Đề nghị khôi phục")).toBeVisible()],
      ["join", `/join/${invited.code}`, () => expect(button(page, "Vào nhóm")).toBeVisible()],
      ["join-refused", `/join/${"a".repeat(26)}`, () => expect(page.getByText("Mã mời này không dùng được")).toBeVisible()],
    ];
    const dialogs: [string, () => Promise<unknown>][] = [
      ["create", async () => { await open(page, "/hubs"); await button(page, "Tạo nhóm").click(); }],
      ["invite", async () => { await open(page, `/hubs/${hub.id}`); await button(page, "Mời").click(); await expect(page.getByText(code!)).toBeVisible(); }],
      ["propose", async () => { await open(page, `/hubs/${hub.id}?tab=members`); await option(page, "Đề nghị đưa ra khỏi nhóm", "Tùy chọn cho Trần Bình"); }],
      ["leave", async () => { await open(page, `/hubs/${hub.id}`); await option(page, "Rời nhóm"); }],
    ];
    const wrong: string[] = []; // all of them at once, as one run takes minutes
    const check = (where: string, scope?: string) => looksRight(page, where, scope).catch((error) => wrong.push(`${where}: ${error}`));
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    const shot = async (name: string) => {
      await page.waitForTimeout(300);
      if (width === 360 || width === 1440) await page.screenshot({ path: `docs/screenshots/hubs/${name}-${width}-${colorScheme}.png` });
    };
    for (const [name, path, ready] of screens) {
      await open(page, path);
      await ready();
      await shot(name);
      await check(`${name} ${width}`);
    }
    for (const [name, show] of dialogs) {
      await show();
      await shot(name);
      await check(`${name} ${width}`, "[role=dialog]");
    }
    expect(wrong).toEqual([]);
  });
}
