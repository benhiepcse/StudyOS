import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { removeUsers, createUser, recoveryLinks } from "../integration/helpers";
import { contrastOnScreen, tooLow } from "./contrast";

// Runs on the production build, against the local Supabase stack. The accounts are made here and removed at the end.
const PASSWORD = "mat-khau-dung-1";
const NAME = "Nguyễn Thị Ánh";
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0";
const WRONG = /^Tên tài khoản hoặc mật khẩu không đúng\. Kiểm tra lại/;

async function account() {
  const email = `e2e-${randomUUID()}@example.test`;
  await createUser({ email, password: PASSWORD, metadata: { display_name: NAME } });
  return email;
}
test.afterAll(removeUsers);

const failed = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  failed.set(page, errors);
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
});
test.afterEach(({ page }) => expect(failed.get(page)).toEqual([]));

const emailBox = (page: Page) => page.getByLabel(/^(Tên tài khoản|Email)$/);
const passwordBox = (page: Page, label = "Mật khẩu") => page.getByLabel(label, { exact: true });
const submit = (page: Page) => page.getByRole("button", { name: "Đăng nhập", exact: true });
const alert = (page: Page) => page.locator("main").getByRole("alert");
const today = (page: Page) => page.getByRole("heading", { name: "Hôm nay", exact: true });

/** Waits until React has taken over the page. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("html.glass-frost-only, defs filter").first()).toBeAttached();
}
async function fill(page: Page, email: string, password: string) {
  await emailBox(page).fill(email);
  await passwordBox(page).fill(password);
  await submit(page).click();
}
async function signIn(page: Page, email: string, path = "/sign-in", password = PASSWORD) {
  await open(page, path);
  await fill(page, email, password);
  await expect(today(page)).toBeVisible({ timeout: 15_000 });
}
/** The account menu names who is signed in. */
async function showsAccount(page: Page, email: string) {
  await page.getByRole("button", { name: /^Tài khoản của/ }).click();
  await expect(page.getByRole("menu").getByText(email)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}
/** The button is in Settings. */
async function signOut(page: Page) {
  await open(page, "/settings");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
}
const settled = (target: Locator) => target.evaluate((el) =>
  Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.timeline === document.timeline && a.effect!.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
/** An answer of the server that the local stack cannot be made to give. The body is what the real route sends. */
const answer = (page: Page, route: string, status: number, code: string, message: string) =>
  page.route(`**/api/v1/auth/${route}`, (r) => r.fulfill({ status, json: { error: { code, message }, request_id: randomUUID() } }));

test("the right password: spinner, tick, a welcome with the person's name, then the app", async ({ page }) => {
  const email = await account();
  await open(page, "/sign-in");
  await emailBox(page).fill(email);
  await passwordBox(page).fill(PASSWORD);
  // Holds the answer, so that the spinner can be looked at.
  let release = () => {};
  await page.route("**/api/v1/auth/sign-in", async (route) => {
    await new Promise<void>((done) => { release = done; });
    await route.continue();
  });
  await submit(page).click();
  const busy = page.getByRole("button", { name: "Đang kiểm tra" });
  await expect(busy).toBeFocused();
  await expect.poll(async () => (await busy.boundingBox())!.width).toBe(54);
  release();
  await expect(page.getByRole("button", { name: "Đã đăng nhập" })).toHaveCSS("width", "54px");
  await expect(page.getByRole("heading", { name: `Chào ${NAME}` })).toBeVisible();
  await expect(page.getByRole("link", { name: "Vào StudyOS" })).toBeFocused();
  await expect(emailBox(page)).toBeHidden();
  await expect(today(page)).toBeVisible();
  await expect(page).toHaveURL("/today");
  await showsAccount(page, email);
});

test("a wrong password and an unknown email give the same answer: a shake, an alert, the password selected", async ({ page }) => {
  const known = await account();
  const seen: (string | null)[] = [];
  for (const email of [known, `la-${randomUUID()}@example.test`]) {
    await open(page, "/sign-in");
    await page.evaluate(() => {
      document.addEventListener("animationstart", (e) => { document.body.dataset.moved = `${document.body.dataset.moved ?? ""} ${e.animationName}`; });
    });
    await fill(page, email, "sai-mat-khau");
    await expect(alert(page)).toHaveText(WRONG);
    seen.push(await alert(page).textContent());
    await expect(page.locator("body")).toHaveAttribute("data-moved", /auth-no/);
    await expect(passwordBox(page)).toBeFocused();
    await expect(passwordBox(page)).toHaveAttribute("aria-invalid", "true");
    await expect(passwordBox(page)).toHaveAccessibleDescription(WRONG);
    expect(await passwordBox(page).evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, "sai-mat-khau".length]);
    // Typing again takes the message away.
    await page.keyboard.type("x");
    await expect(alert(page)).toBeHidden();
    await expect(passwordBox(page)).not.toHaveAttribute("aria-invalid");
  }
  expect(seen[0]).toBe(seen[1]);
  await expect(page.getByText(/còn \d+ lần/i)).toHaveCount(0);
});

test("the same mistake twice is announced twice", async ({ page }) => {
  await open(page, "/sign-in");
  await fill(page, `la-${randomUUID()}@example.test`, "sai-mat-khau");
  await expect(alert(page)).toHaveText(WRONG);
  const first = await alert(page).locator("p").elementHandle();
  await page.keyboard.press("Enter");
  await expect.poll(() => first!.evaluate((el) => el.isConnected)).toBe(false);
  await expect(alert(page)).toHaveText(WRONG);
});

test("too many tries, a broken server and no network each say what to do, and the next try works", async ({ page }) => {
  const email = await account();
  await open(page, "/sign-in");
  await answer(page, "sign-in", 429, "RATE_LIMITED", "Bạn thao tác quá nhanh. Thử lại sau ít phút.");
  await fill(page, email, PASSWORD);
  await expect(alert(page)).toHaveText("Bạn thao tác quá nhanh. Thử lại sau ít phút.");
  await expect(passwordBox(page)).not.toHaveAttribute("aria-invalid");
  await page.unroute("**/api/v1/auth/sign-in");

  await page.route("**/api/v1/auth/sign-in", (route) => route.fulfill({ status: 502, contentType: "text/html", body: "<h1>Bad gateway</h1>" }));
  await submit(page).click();
  await expect(alert(page)).toHaveText("Có lỗi xảy ra. Thử lại sau ít phút.");
  await page.unroute("**/api/v1/auth/sign-in");

  await page.route("**/api/v1/auth/sign-in", (route) => route.abort());
  await submit(page).click();
  await expect(alert(page)).toHaveText("Không kết nối được. Kiểm tra mạng rồi thử lại.");
  await page.unroute("**/api/v1/auth/sign-in");

  await submit(page).click();
  await expect(today(page)).toBeVisible({ timeout: 15_000 });
});

test("empty or half-typed fields are named without asking the server", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/v1/auth/sign-in", (route) => { asked++; return route.abort(); });
  await open(page, "/sign-in");
  await submit(page).click();
  await expect(page.getByText("Nhập tên tài khoản của bạn.")).toBeVisible();
  await expect(page.getByText("Nhập mật khẩu của bạn.")).toBeVisible();
  await expect(emailBox(page)).toBeFocused();
  await fill(page, "ten@truong", "x");
  await expect(emailBox(page)).toHaveAccessibleDescription("Tên tài khoản chỉ có chữ không dấu, số, dấu chấm và gạch. Ví dụ: minhanh");
  expect(asked).toBe(0);
});

test("pressing the button again while it is busy sends nothing more", async ({ page }) => {
  let asked = 0, release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route("**/api/v1/auth/sign-in", async (route) => {
    asked++;
    await held;
    await route.fulfill({ status: 401, json: { error: { code: "INVALID_CREDENTIALS", message: "x" }, request_id: "x" } });
  });
  await open(page, "/sign-in");
  await fill(page, "ten@example.test", "x");
  await page.getByRole("button", { name: "Đang kiểm tra" }).click({ force: true }); // it is aria-disabled
  await passwordBox(page).press("Enter");
  await page.waitForTimeout(200);
  release();
  await expect(alert(page)).toBeVisible();
  expect(asked).toBe(1);
});

test("the eye shows the password, and Caps Lock is announced", async ({ page }) => {
  await open(page, "/sign-in");
  await passwordBox(page).fill("bi-mat");
  const eye = page.getByRole("button", { name: "Hiện mật khẩu" });
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  await eye.click();
  await expect(passwordBox(page)).toHaveAttribute("type", "text");
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await eye.click();
  await expect(passwordBox(page)).toHaveAttribute("type", "password");

  // Playwright's keyboard cannot turn Caps Lock on, so the key event says that it is.
  const key = (on: boolean) => passwordBox(page).evaluate((el, modifierCapsLock) =>
    el.dispatchEvent(new KeyboardEvent("keyup", { key: "A", modifierCapsLock, bubbles: true })), on);
  const note = page.locator("[aria-live=polite]", { hasText: "Caps Lock đang bật" });
  await expect(note).toHaveCount(0);
  await key(true);
  await expect(note).toBeVisible();
  await expect(passwordBox(page)).toHaveAccessibleDescription("Caps Lock đang bật");
  await key(false);
  await expect(note).toHaveCount(0);
});

test("signed out, a page of the app asks for a sign-in and then opens", async ({ page }) => {
  const email = await account();
  await page.goto("/today?tu=thu");
  await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent("/today?tu=thu")}`);
  await signIn(page, email, page.url());
  await expect(page).toHaveURL("/today?tu=thu");
});

for (const next of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
  test(`next=${next} is ignored`, async ({ page }) => {
    const left: string[] = [];
    page.on("request", (r) => { if (r.isNavigationRequest() && !r.url().startsWith("http://127.0.0.1")) left.push(r.url()); });
    await signIn(page, await account(), `/sign-in?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL("/today");
    expect(left).toEqual([]);
  });
}

test("after signing out, Back shows nothing of the account", async ({ page }) => {
  const email = await account();
  await signIn(page, email);
  await page.goto("/today?hai");
  await page.goto("/today?ba");
  await showsAccount(page, email);
  expect(await page.content()).toContain(email);
  await signOut(page);
  await expect(submit(page)).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(await page.content()).not.toContain(email); // it was in a closed menu, so look at the whole document
    await expect(today(page)).toHaveCount(0);
  }
});

test("a sign-out that fails says so and leaves the button", async ({ page }) => {
  await signIn(page, await account());
  await answer(page, "sign-out", 500, "INTERNAL", "Có lỗi xảy ra. Thử lại sau ít phút.");
  await signOut(page);
  await expect(alert(page).filter({ hasText: "Chưa đăng xuất được." })).toBeVisible();
  await page.unroute("**/api/v1/auth/sign-out");
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(submit(page)).toBeVisible();
});

test("no route and no link creates an account", async ({ page, request, baseURL }) => {
  const headers = { origin: baseURL! };
  for (const path of ["sign-up", "signup", "register", "google"])
    expect((await request.post(`/api/v1/auth/${path}`, { headers, data: {} })).status(), path).toBe(404);
  for (const path of ["/sign-up", "/register"])
    expect((await request.get(path, { maxRedirects: 0 })).headers().location, path).toMatch(/^\/sign-in\?/);
  for (const path of ["/sign-in", "/recover", "/reset"]) {
    await open(page, path);
    await expect(page.getByText(/đăng ký|tạo tài khoản|sign up|google/i)).toHaveCount(0);
    for (const href of await page.locator("a").evaluateAll((all) => all.map((a) => a.getAttribute("href"))))
      expect(["/sign-in", "/recover", "/today"]).toContain(href);
  }
  await open(page, "/sign-in");
  await expect(page.getByText("Tài khoản do người quản lý app cấp.")).toBeVisible();
});

test("the password never gets into the address, also when the form is sent before the page's script runs", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/sign-in?next=%2Ftoday");
  await emailBox(page).fill("ten@example.test");
  await passwordBox(page).fill("bi-mat-lam");
  const sent = page.waitForRequest((r) => r.isNavigationRequest());
  await submit(page).click();
  const request = await sent;
  expect(request.url() + (request.postData() ?? "")).not.toMatch(/bi-mat-lam|ten%40|ten@/);
  await context.close();
});

test("recovery from the first page to the app, through the mailbox", async ({ page }) => {
  test.setTimeout(60_000);
  const email = await account();
  await open(page, "/sign-in");
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page.getByRole("heading", { name: "Quên mật khẩu?" })).toBeVisible();
  await expect(page.getByText(/bằng chính trình duyệt này/).first()).toBeVisible();
  await expect(page.getByText(/nhờ người đã cấp tài khoản/)).toBeVisible();

  // The same answer for an address without an account.
  const said: string[] = [];
  for (const address of [`la-${randomUUID()}@example.test`, email]) {
    await open(page, "/recover");
    await emailBox(page).fill(address);
    await page.getByRole("button", { name: "Gửi liên kết" }).click();
    const done = page.getByRole("heading", { name: "Kiểm tra hộp thư" });
    await expect(done).toBeFocused();
    said.push(await page.locator("main").innerText());
  }
  expect(said[0]).toBe(said[1]);

  const [link] = await recoveryLinks(email);
  await page.goto(link!);
  await expect(page).toHaveURL("/reset");
  await expect(page.locator("html.glass-frost-only, defs filter").first()).toBeAttached();
  const fresh = passwordBox(page, "Mật khẩu mới"), save = page.getByRole("button", { name: "Lưu mật khẩu" });
  await save.click();
  await expect(fresh).toHaveAccessibleDescription(/^Nhập mật khẩu mới\./);
  await fresh.fill("mat-khau-moi-2");
  await save.click();
  await expect(page.getByRole("heading", { name: "Đã đổi mật khẩu" })).toBeVisible();
  await expect(today(page)).toBeVisible();
  await showsAccount(page, email);

  await signOut(page);
  await expect(submit(page)).toBeVisible();
  await signIn(page, email, "/sign-in", "mat-khau-moi-2");
});

test("the answer to a new password gets lost: it points to the sign-in, where the new one works", async ({ page }) => {
  test.setTimeout(60_000);
  const email = await account();
  await open(page, "/recover");
  await emailBox(page).fill(email);
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await expect(page.getByRole("heading", { name: "Kiểm tra hộp thư" })).toBeFocused();
  const [link] = await recoveryLinks(email);
  await page.goto(link!);
  await page.route("**/api/v1/auth/reset", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await passwordBox(page, "Mật khẩu mới").fill("mat-khau-moi-2");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(alert(page)).toHaveText(/có thể đã đổi rồi.*đăng nhập bằng mật khẩu mới/);
  await page.getByRole("link", { name: "Về trang đăng nhập" }).click();
  await signIn(page, email, "/sign-in", "mat-khau-moi-2");
});

test("leaving the sign-in while it is refused breaks nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/sign-in");
  let answered = () => {};
  const refused = new Promise<void>((done) => (answered = done));
  await page.route("**/api/v1/auth/sign-in", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.fulfill({ status: 401, json: { error: { code: "INVALID_CREDENTIALS" } } });
    answered();
  });
  await emailBox(page).fill("ten@example.test");
  await passwordBox(page).fill("sai-mat-khau");
  await submit(page).click();
  await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
  await expect(page.getByRole("heading", { name: "Quên mật khẩu?" })).toBeVisible();
  await refused;
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test("a link that does not work leads back to asking for another, and /reset without one says so", async ({ page }) => {
  await page.goto("/auth/callback?code=sai");
  await expect(page).toHaveURL("/recover?error=link");
  await expect(alert(page)).toHaveText(/Liên kết đã hết hạn/);
  await open(page, "/recover?error=rate_limited");
  await expect(alert(page)).toHaveText(/Đợi vài phút/);
  await open(page, "/recover?error=constructor");
  await expect(alert(page)).toBeHidden();

  await open(page, "/reset");
  await passwordBox(page, "Mật khẩu mới").fill("mat-khau-moi-2");
  await page.getByRole("button", { name: "Lưu mật khẩu" }).click();
  await expect(alert(page)).toHaveText(/không còn hiệu lực/);
  await page.getByRole("link", { name: "Yêu cầu liên kết mới" }).click();
  await expect(page.getByRole("heading", { name: "Quên mật khẩu?" })).toBeVisible();
});

test("send again brings the form back with the address in it", async ({ page }) => {
  await open(page, "/recover");
  await emailBox(page).fill("ten@example.test");
  await page.getByRole("button", { name: "Gửi liên kết" }).click();
  await page.getByRole("button", { name: "Gửi lại" }).click();
  await expect(emailBox(page)).toBeFocused();
  await expect(emailBox(page)).toHaveValue("ten@example.test");
  await expect(page.getByRole("button", { name: "Gửi liên kết" })).toBeVisible();
});

test("the keyboard alone is enough, and every stop shows its focus", async ({ page }) => {
  const email = await account();
  await open(page, "/sign-in");
  const ring = () => page.evaluate(() => {
    const el = document.activeElement!;
    return getComputedStyle(el.matches("input") ? el.parentElement! : el).outlineStyle;
  });
  const stops = [emailBox(page), passwordBox(page), page.getByRole("button", { name: "Hiện mật khẩu" }), page.getByRole("link", { name: "Quên mật khẩu?" }), submit(page)];
  for (const stop of stops) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
    expect(await ring()).toBe("solid");
  }
  await page.keyboard.press("Enter");
  await expect(emailBox(page)).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("link", { name: "Vào StudyOS" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(today(page)).toBeVisible();
});

test("with reduced motion nothing moves and the flow is the same", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const email = await account();
  await open(page, "/sign-in");
  await page.evaluate(() => {
    for (const kind of ["animationstart", "transitionrun"]) document.addEventListener(kind, (e) => {
      if ((e.target as Element).closest(".auth-card")) document.body.dataset.moved = `${kind} ${(e.target as Element).className}`;
    });
  });
  await fill(page, email, "sai-mat-khau");
  await expect(alert(page)).toHaveText(WRONG);
  await passwordBox(page).fill(PASSWORD);
  await submit(page).click();
  await expect(page.getByRole("heading", { name: `Chào ${NAME}` })).toBeVisible();
  // Read once: an expectation that waits would pass on the next page.
  expect(await page.evaluate(() => document.body.dataset.moved)).toBeUndefined();
  await expect(today(page)).toBeVisible();
});

test.describe("on a phone, 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  test("nothing scrolls sideways and everything is at least 44 px high", async ({ page }) => {
    for (const path of ["/sign-in", "/recover?error=link", "/reset"]) {
      await open(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(360);
      const small = await page.locator("main :is(a, button, .control-edge)").evaluateAll((all) =>
        all.filter((el) => el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().height < 44).map((el) => el.outerHTML.slice(0, 90)));
      expect(small, path).toEqual([]);
    }
    await signIn(page, await account());
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

for (const glass of ["bent", "frosted"] as const) for (const theme of ["light", "dark"] as const) test.describe(`${glass} glass, ${theme}`, () => {
  test.use({ ...(glass === "frosted" ? { userAgent: FIREFOX } : {}), colorScheme: theme });

  test("every state is readable and axe finds nothing", async ({ page }) => {
    test.setTimeout(90_000);
    const problems: string[] = [];
    const check = async (where: string) => {
      await settled(page.locator("main"));
      for (const amount of ["0.5", "1", "2"]) {
        const style = await page.addStyleTag({ content: `.glass { --glass-amount: ${amount} }` });
        const list = await contrastOnScreen(page, "main");
        expect(list.length, where).toBeGreaterThan(2);
        problems.push(...tooLow(list, `${where} ×${amount}`));
        await style.evaluate((el) => (el as Element).remove());
      }
      const { violations } = await new AxeBuilder({ page }).analyze();
      problems.push(...violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`));
    };
    const caps = () => passwordBox(page).evaluate((el) => el.dispatchEvent(new KeyboardEvent("keyup", { key: "A", modifierCapsLock: true, bubbles: true })));

    await open(page, "/sign-in");
    await check("sign-in");
    await submit(page).click();
    await check("empty fields");
    await fill(page, "ten@example.test", "sai-mat-khau");
    await expect(alert(page)).toBeVisible();
    await caps();
    await check("wrong password");
    await open(page, "/recover?error=link");
    await check("recover");
    await open(page, "/reset");
    await check("reset");

    // The welcome and the answer of recovery, held on screen: the page would go on by itself.
    await page.route("**/api/v1/auth/sign-in", (r) => r.fulfill({ json: { data: { name: NAME, next: "#" }, request_id: "x" } }));
    await open(page, "/sign-in");
    await fill(page, "ten@example.test", PASSWORD);
    await expect(page.getByRole("heading", { name: `Chào ${NAME}` })).toBeVisible();
    await check("welcome");
    await page.route("**/api/v1/auth/recover", (r) => r.fulfill({ json: { data: null, request_id: "x" } }));
    await open(page, "/recover");
    await emailBox(page).fill("ten@example.test");
    await page.getByRole("button", { name: "Gửi liên kết" }).click();
    await expect(page.getByRole("heading", { name: "Kiểm tra hộp thư" })).toBeFocused();
    await check("sent");

    await page.unroute("**/api/v1/auth/sign-in");
    await signIn(page, await account());
    await check("today");
    expect([...new Set(problems)]).toEqual([]);
  });

  test("the card is one glass body with the optics of this browser", async ({ page }) => {
    await open(page, "/sign-in");
    await expect(page.locator(".glass")).toHaveCount(1);
    const filter = await page.locator(".auth-card > .glass__optic").evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(filter).toContain(glass === "bent" ? "url(" : "blur(24px)");
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`with forced colours, ${colorScheme}, fields, button and card keep an edge`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme, reducedMotion: "reduce" });
    await open(page, "/sign-in");
    /** Whether a line runs down the left side of the element, through its middle. */
    const edge = async (target: Locator) => {
      const png = (await target.screenshot()).toString("base64");
      return page.evaluate(async (data) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d")!;
        ctx.drawImage(bitmap, 0, 0);
        const { data: px } = ctx.getImageData(0, Math.floor(bitmap.height / 2), 8, 1);
        const light = [...Array(8).keys()].map((x) => px[x * 4]! + px[x * 4 + 1]! + px[x * 4 + 2]!);
        return Math.max(...light) - Math.min(...light) > 240;
      }, png);
    };
    for (const [what, target] of [["card", page.locator(".auth-card")], ["email", page.locator(".control-edge").first()],
      ["password", page.locator(".control-edge").last()], ["button", submit(page)]] as const) expect(await edge(target), what).toBe(true);
    await passwordBox(page).focus();
    await expect(page.locator(".control-edge").last()).toHaveCSS("outline-style", "solid");
    // The spinner has to show that it turns: one side of the ring is missing.
    await page.route("**/api/v1/auth/sign-in", () => {});
    await fill(page, "ten@example.test", "x");
    const sides = await page.locator(".auth-go i").evaluate((el) => [getComputedStyle(el).borderTopColor, getComputedStyle(el).borderLeftColor]);
    expect(new Set(sides).size).toBe(2);
  });
}
