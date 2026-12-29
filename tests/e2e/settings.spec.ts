import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { contrastOnScreen, tooLow } from "./contrast";
import { open, PERSON, signIn } from "./shell";

// Runs on the production build. How the page looks at every size is in shell.spec.ts.
const PASSWORD = "mat-khau-dung-1", NEW = "mat-khau-moi-9";
test.afterAll(removeUsers);

let email = "";
test.beforeEach(async ({ page, context, baseURL }) => {
  email = `e2e-${randomUUID()}@example.test`;
  await signIn(context, baseURL!, { email, password: PASSWORD });
  await open(page, "/settings");
});

const profile = (page: Page) => page.getByRole("form", { name: "Hồ sơ" });
const nameBox = (page: Page) => profile(page).getByLabel("Tên hiển thị");
const zone = (page: Page) => profile(page).getByRole("combobox", { name: "Múi giờ" });
const week = (page: Page) => profile(page).getByRole("combobox", { name: /^Ngày đầu tuần/ });
const save = (page: Page) => profile(page).getByRole("button", { name: "Lưu thay đổi" });
const ask = (page: Page) => page.getByRole("dialog", { name: "Đăng nhập lại" });
/** What the page sends to change the profile. */
function writes(page: Page) {
  const sent: { body: unknown; key?: string; version?: string }[] = [];
  page.on("request", (r) => {
    if (r.method() === "PATCH") sent.push({ body: r.postDataJSON(), key: r.headers()["idempotency-key"], version: r.headers()["if-match"] });
  });
  return sent;
}

test("name, time zone and first day of the week are saved, and are there after a reload", async ({ page }) => {
  const sent = writes(page);
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Không có gì thay đổi.");
  await nameBox(page).fill(`  ${PERSON} `);
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Không có gì thay đổi.");
  expect(sent).toEqual([]);

  await nameBox(page).fill("Trần Bình");
  await zone(page).click();
  await page.keyboard.type("tokyo");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(zone(page)).toHaveValue("Asia/Tokyo");
  await week(page).click();
  await page.getByRole("option", { name: "Chủ nhật" }).click();
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Đã lưu.");
  await expect(page.getByRole("button", { name: "Tài khoản của Trần Bình" })).toBeVisible();
  expect(sent.map(({ body }) => body)).toEqual([{ displayName: "Trần Bình", timezone: "Asia/Tokyo", weekStart: 0 }]);

  await page.reload();
  await expect(nameBox(page)).toHaveValue("Trần Bình");
  await expect(zone(page)).toHaveValue("Asia/Tokyo");
  await expect(week(page)).toHaveText("Chủ nhật");
});

test("an empty name is pointed out and not sent", async ({ page }) => {
  const sent = writes(page);
  await nameBox(page).fill("   ");
  await save(page).click();
  await expect(nameBox(page)).toHaveAccessibleDescription("Nhập tên của bạn.");
  await expect(nameBox(page)).toBeFocused();
  expect(sent).toEqual([]);
});

test("the time zone is found without accents and by country, and Escape keeps the old one", async ({ page }) => {
  await zone(page).click();
  await expect(page.getByRole("option", { selected: true })).toBeInViewport();
  await page.keyboard.type("việt nam");
  await expect(page.getByRole("option")).toHaveText(/^Asia\/Ho_Chi_Minh/);
  await zone(page).fill("khong co");
  await expect(page.getByText("Không tìm thấy.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(zone(page)).toHaveValue("Asia/Ho_Chi_Minh");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(zone(page)).toHaveValue("Asia/Hong_Kong");
});

test("a profile changed elsewhere: what was typed stays, the rest is the newest, and the page says so", async ({ page, baseURL }) => {
  await nameBox(page).fill("Tên của tôi");
  const { data } = await (await page.request.get("/api/v1/me")).json();
  const other = await page.request.patch("/api/v1/me", {
    headers: { origin: baseURL!, "Idempotency-Key": randomUUID(), "If-Match": `"${data.version}"` }, data: { displayName: "Tên ở máy khác", weekStart: 6 },
  });
  expect(other.status()).toBe(200);
  await save(page).click();
  await expect(profile(page).getByRole("alert")).toHaveText(/^Hồ sơ đã được sửa ở nơi khác/);
  await expect(nameBox(page)).toHaveValue("Tên của tôi");
  await expect(week(page)).toHaveText(/Thứ Bảy/);
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Đã lưu.");
});

test("when the answer is lost, saving again sends the same command and changes the profile once", async ({ page }) => {
  const sent = writes(page);
  await nameBox(page).fill("Trần Bình");
  await page.route("**/api/v1/me", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await save(page).click();
  await expect(profile(page).getByRole("alert")).toHaveText(/^Không kết nối được/);
  await expect(nameBox(page)).toHaveValue("Trần Bình");
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Đã lưu.");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  const { data } = await (await page.request.get("/api/v1/me")).json();
  expect(`"${data.version - 1}"`).toBe(sent[0]!.version);
});

test("a session that ends while typing: sign in again, and what was typed is saved", async ({ page, context }) => {
  const sent = writes(page);
  await nameBox(page).fill("Đang gõ dở");
  await page.getByLabel("Mật khẩu mới", { exact: true }).fill("chua-gui-di");
  await context.clearCookies();
  await save(page).click();
  await expect(ask(page)).toBeVisible();
  await expect(ask(page)).toContainText(email);
  const password = ask(page).getByLabel("Mật khẩu", { exact: true });
  await expect(password).toBeFocused();

  await password.fill("sai-mat-khau");
  await page.keyboard.press("Enter");
  await expect(password).toHaveAccessibleDescription("Mật khẩu không đúng.");
  await password.fill(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(ask(page)).toHaveCount(0);
  await expect(profile(page).getByRole("status")).toHaveText("Đã lưu.");
  await expect(nameBox(page)).toHaveValue("Đang gõ dở");
  await expect(page.getByLabel("Mật khẩu mới", { exact: true })).toHaveValue("chua-gui-di");
  await expect(save(page)).toBeFocused();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  await page.reload();
  await expect(nameBox(page)).toHaveValue("Đang gõ dở");
});

test("the question can be put off: nothing is lost, and saving asks again", async ({ page, context }) => {
  await nameBox(page).fill("Đang gõ dở");
  await context.clearCookies();
  await save(page).click();
  await ask(page).getByRole("button", { name: "Để sau" }).click();
  await expect(profile(page).getByRole("alert")).toHaveText(/^Phiên đăng nhập đã hết/);
  await expect(nameBox(page)).toHaveValue("Đang gõ dở");
  await save(page).click();
  await expect(ask(page)).toBeVisible();
});

test("the password changes only with the right current one", async ({ page }) => {
  const form = page.getByRole("form", { name: "Đổi mật khẩu" });
  const current = form.getByLabel("Mật khẩu hiện tại", { exact: true });
  await current.fill("sai-mat-khau");
  await form.getByLabel("Mật khẩu mới", { exact: true }).fill(NEW);
  await form.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(current).toHaveAccessibleDescription("Mật khẩu hiện tại không đúng.");
  await current.fill(PASSWORD);
  await form.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(form.getByRole("status")).toHaveText(/^Đã đổi mật khẩu/);
  // This session goes on.
  await page.reload();
  await expect(nameBox(page)).toHaveValue(PERSON);
});

test("signing out with unsaved text goes straight to the sign-in page", async ({ page }) => {
  let asked = 0;
  page.on("dialog", (dialog) => { asked++; void dialog.dismiss(); });
  await nameBox(page).fill("Đang gõ dở");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(asked).toBe(0);
});

test("signing out ends the session", async ({ page }) => {
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto("/settings");
  await expect(page).toHaveURL("/sign-in?next=%2Fsettings");
});

test("the theme can be chosen here, together with the button in the header", async ({ page }) => {
  const theme = (name: string) => page.getByRole("radiogroup", { name: "Giao diện" }).getByRole("radio", { name });
  await expect(theme("Hệ thống")).toBeChecked();
  await theme("Tối").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(theme("Tối")).toBeChecked();
  await page.getByRole("button", { name: "Đổi giao diện sáng hoặc tối" }).click();
  await expect(theme("Sáng")).toBeChecked();
  await theme("Hệ thống").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
});

test("the motion of the backdrop is off until it is chosen, stays after a reload, and the system setting wins", async ({ page }) => {
  const motion = (name: string) => page.getByRole("radiogroup", { name: "Chuyển động của nền" }).getByRole("radio", { name });
  const ball = page.locator(".sphere").last();
  const translate = () => ball.evaluate((el) => getComputedStyle(el).translate);
  await expect(motion("Tắt")).toBeChecked();
  await expect(ball).toHaveCSS("animation-name", "none");
  await motion("Nhẹ").click();
  await expect(ball).toHaveCSS("animation-name", "sphere-float");
  await page.mouse.move(20, 20);
  await page.waitForTimeout(100);
  expect(await translate()).toBe("none");
  await motion("Đầy đủ").click();
  await page.reload();
  await expect(motion("Đầy đủ")).toBeChecked();
  await page.mouse.move(1200, 600);
  await expect.poll(translate).toMatch(/^[1-9][\d.]*px/);
  // Small: at most 1.4 % of the longer side of the screen.
  expect(Math.abs(parseFloat(await translate()))).toBeLessThan(1280 * 0.0141);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(ball).toHaveCSS("animation-name", "none");
  await expect.poll(translate).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await motion("Tắt").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-motion");
  await expect(ball).toHaveCSS("animation-name", "none");
});

test("the account menu shows who is signed in and leads to Settings, on a phone too", async ({ page }) => {
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await page.goto("/today");
    const button = page.getByRole("button", { name: `Tài khoản của ${PERSON}` });
    await button.click();
    await expect(page.getByRole("menu")).toContainText(PERSON);
    await expect(page.getByRole("menu")).toContainText(email);
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem", { name: "Cài đặt" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/settings");
  }
});

test("signing out from the account menu ends the session; when it fails, a message says so", async ({ page }) => {
  const signOut = async () => {
    await page.getByRole("button", { name: `Tài khoản của ${PERSON}` }).click();
    await page.getByRole("menuitem", { name: "Đăng xuất" }).click();
  };
  await page.route("**/api/v1/auth/sign-out", (route) => route.abort(), { times: 1 });
  await signOut();
  await expect(page.locator(".toast")).toContainText("Chưa đăng xuất được.");
  await signOut();
  await expect(page).toHaveURL(/\/sign-in/);
  await page.goto("/settings");
  await expect(page).toHaveURL("/sign-in?next=%2Fsettings");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the list of time zones and the question are readable and accessible, ${colorScheme}`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const check = async (scope: string) => {
      await page.waitForTimeout(200);
      expect(tooLow(await contrastOnScreen(page, scope))).toEqual([]);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${scope} ${v.id}`)).toEqual([]);
    };
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await zone(page).click();
      await expect(page.getByRole("listbox")).toBeVisible();
      await check("[role=listbox]");
      await page.keyboard.press("Escape");
    }
    await nameBox(page).fill("Đang gõ dở");
    await context.clearCookies();
    await save(page).click();
    await expect(ask(page)).toBeVisible();
    await ask(page).getByRole("button", { name: "Đăng nhập" }).click(); // shows the error as well
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      await check("[role=dialog]");
    }
    expect(await page.evaluate(() => [...document.querySelectorAll(".glass:not([data-flat])")].filter((el) => el.checkVisibility()).length)).toBeLessThanOrEqual(15);
  });
}

test("reminders: which ones, how long before and the quiet hours are saved, and other forms of the page do not get in the way", async ({ page }) => {
  const sent = writes(page), form = page.getByRole("form", { name: "Nhắc hạn" }), pomodoro = page.getByRole("form", { name: "Pomodoro" });
  await expect(page.getByText(/Nhắc chỉ hiện trong StudyOS/)).toBeVisible();
  const tasks = form.getByRole("group", { name: "Nhắc trước, Task đến hạn" });
  await expect(tasks.getByRole("button", { pressed: true })).toHaveText(["2 giờ", "1 ngày"]);
  await expect(form.getByRole("switch", { name: "Phiên học đã xếp" })).not.toBeChecked();
  for (const mark of ["2 giờ", "1 ngày"]) await tasks.getByRole("button", { name: mark, exact: true }).click();
  await form.getByRole("button", { name: "Lưu nhắc hạn" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "Chọn ít nhất một mốc." })).toBeVisible();
  await expect(tasks.getByRole("button", { name: "30 phút" })).toBeFocused();
  expect(sent).toEqual([]);
  await page.keyboard.press("Space");
  await form.getByRole("switch", { name: "Giờ yên lặng" }).click();
  await form.getByRole("textbox", { name: "Từ" }).fill("23:00");

  await pomodoro.getByRole("textbox", { name: "Học (phút)" }).fill("0");
  await pomodoro.getByRole("button", { name: "Lưu Pomodoro" }).click();
  await expect(pomodoro).toContainText("Nhập số từ 1 đến 120.");
  await pomodoro.getByRole("textbox", { name: "Học (phút)" }).fill("50");
  await pomodoro.getByRole("button", { name: "Lưu Pomodoro" }).click();
  await expect(pomodoro.getByRole("status")).toHaveText("Đã lưu.");
  await form.getByRole("button", { name: "Lưu nhắc hạn" }).click();
  await expect(form.getByRole("status")).toHaveText("Đã lưu.");
  await nameBox(page).fill("Trần Bình");
  await save(page).click();
  await expect(profile(page).getByRole("status")).toHaveText("Đã lưu.");

  await page.reload();
  await expect(tasks.getByRole("button", { pressed: true })).toHaveText(["30 phút"]);
  await expect(form.getByRole("textbox", { name: "Từ" })).toHaveValue("23:00");
  await open(page, "/focus");
  await page.getByRole("radio", { name: "Pomodoro" }).click();
  await expect(page.getByText("Học 50 phút, nghỉ 5 phút.")).toBeVisible();
});

test("reminders changed elsewhere: what was chosen here stays, and the person decides", async ({ page }) => {
  const form = page.getByRole("form", { name: "Nhắc hạn" });
  await form.getByRole("switch", { name: "Lịch thi" }).click();
  const { data } = await (await page.request.get("/api/v1/me")).json();
  await page.route("**/api/v1/me", (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));
  const other = await page.request.patch("/api/v1/me", { data: { quietHours: { from: "21:00", to: "06:00" } }, headers: { origin: new URL(page.url()).origin, "Idempotency-Key": randomUUID(), "If-Match": `"${data.version}"` } });
  expect(other.status()).toBe(200);
  await page.unroute("**/api/v1/me");
  await form.getByRole("button", { name: "Lưu nhắc hạn" }).click();
  await expect(form).toContainText("Dữ liệu đã đổi ở nơi khác");
  await expect(form.getByRole("switch", { name: "Lịch thi" })).not.toBeChecked();
  await form.getByRole("button", { name: "Giữ nội dung của tôi" }).click();
  await form.getByRole("button", { name: "Lưu nhắc hạn" }).click();
  await expect(form.getByRole("status")).toHaveText("Đã lưu.");
});
