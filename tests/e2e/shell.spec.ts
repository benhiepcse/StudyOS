import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { contrastOnPage, contrastOnScreen, tooLow } from "./contrast";
import { BARS } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build. The accounts are made here and removed at the end.
const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0";
test.afterAll(removeUsers);

const failed = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page, context, baseURL }) => {
  const errors: string[] = [];
  failed.set(page, errors);
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await signIn(context, baseURL!);
});
test.afterEach(({ page }) => expect(failed.get(page)).toEqual([]));

const menu = (page: Page) => page.locator(".top-bar__nav");
const more = (page: Page) => menu(page).getByRole("button", { name: "Thêm màn hình khác" });
const still = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => !(a.timeline instanceof ScrollTimeline)).map((a) => a.finished.catch(() => {}))));

const sub = (page: Page) => page.locator(".sub-nav");
const PARTS = ["Tổng quan", "Kế hoạch", "Học tập", "Hub"], PLANNER = ["Hôm nay", "Lịch", "Tuần", "Task", "Ghi chú"];

test("the bar has the four parts at every width, and no part of it lies over another", async ({ page }) => {
  await open(page, "/tasks");
  for (const width of [1440, 1180, 1179, 1024, 900, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(menu(page).getByRole("link"), `${width}`).toHaveText(PARTS);
    await expect(sub(page).getByRole("link"), `${width}`).toHaveText(PLANNER);
    const [logo, first, last, tools, bar, row, title, actions] = await Promise.all([page.locator(".top-bar__logo"), menu(page).getByRole("link").first(), more(page), page.locator(".top-bar__tools > :visible").first(),
      page.locator(".top-bar__body"), sub(page).locator("ul"), page.locator("h1"), page.locator("h1 + *, main button").first()].map(async (part) => (await part.boundingBox())!));
    expect(logo!.x + 34, `${width}`).toBeLessThan(first!.x);
    expect(last!.x + last!.width, `${width}`).toBeLessThanOrEqual(tools!.x);
    expect(bar!.height).toBe(60);
    expect(row!.y - bar!.y - bar!.height, `${width}`).toBeGreaterThanOrEqual(8);
    // Beside the title and the buttons, or above them, but never over them.
    if (width >= 1180) {
      expect(row!.x + row!.width, `${width}`).toBeLessThanOrEqual(actions!.x);
      const name = await page.locator("h1").evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right; });
      expect(name, `${width}`).toBeLessThan(row!.x);
    } else expect(row!.y + row!.height, `${width}`).toBeLessThanOrEqual(title!.y);
    await more(page).click();
    await expect(page.getByRole("menuitem"), `${width}`).toHaveText(["Timer", "Thống kê", "Hướng dẫn"]);
    expect((await page.getByRole("menu").boundingBox())!.y - bar!.y - bar!.height, `${width}`).toBeGreaterThanOrEqual(7.9); // two bodies of glass stay apart
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  }
});

test("the pills are on the open part and screen before any script runs", async ({ browser, context, baseURL }) => {
  const plain = await browser.newContext({ javaScriptEnabled: false, baseURL });
  await plain.addCookies(await context.cookies());
  const page = await plain.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, part, screen] of [["/dashboard", "Tổng quan", null], ["/week", "Kế hoạch", "Tuần"], ["/goals", "Học tập", "Mục tiêu"], ["/hubs", "Hub", null], ["/insights", "", null], ["/settings", null, null]] as const) {
    await page.goto(path);
    for (const [place, name] of [[".top-bar__item", part], [".sub-nav__item", screen]] as const) {
      const item = page.locator(place).filter({ has: page.locator(".nav-pill:visible") }), where = `${path} ${place}`;
      await expect(item, where).toHaveCount(name === null ? 0 : 1);
      if (name === null) continue;
      await expect(item, where).toHaveText(name);
      expect(await item.locator(".nav-pill").boundingBox(), where).toEqual(await item.boundingBox());
    }
  }
  await plain.close();
});

test("the menu works with the keyboard, and the pill sets off before the page is there", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/today");
  const part = (name: string) => menu(page).getByRole("link", { name }), screen = (name: string) => sub(page).getByRole("link", { name });
  await expect(part("Kế hoạch")).toHaveAttribute("aria-current", "true");
  await expect(screen("Hôm nay")).toHaveAttribute("aria-current", "page");
  await screen("Hôm nay").focus();
  await page.keyboard.press("Tab");
  await expect(screen("Lịch")).toBeFocused();
  await expect(screen("Lịch")).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/calendar");

  // Slowed down, so that the way of the pill can be seen. A second press on the way back starts from where it is.
  await page.evaluate(() => document.documentElement.style.setProperty("--time-travel", "2s"));
  const pill = page.locator(".top-bar .nav-pill"), x = () => pill.evaluate((el) => el.getBoundingClientRect().x);
  const start = (await part("Kế hoạch").boundingBox())!, end = (await part("Hub").boundingBox())!;
  const at = await page.evaluate(() => { document.querySelector<HTMLElement>(".top-bar__item[href='/hubs']")!.click(); return new Promise<string>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(`${document.querySelector(".top-bar .nav-pill")!.parentElement!.textContent}`)))); });
  expect(at).toBe("Hub");
  await expect.poll(x).toBeGreaterThan(start.x + 40);
  const before = await x();
  await part("Kế hoạch").click();
  expect(await x()).toBeGreaterThan(start.x + 5);
  expect(before).toBeLessThan(end.x);
  await expect.poll(x).toBeCloseTo(start.x, 0);

  await more(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Timer" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Timer" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("menuitem", { name: "Hướng dẫn" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/guide");
  await expect(more(page)).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("one quiet backdrop fills the screen, stays put while scrolling and is the same one on the next screen", async ({ page }) => {
  await open(page, "/today");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hôm nay");
  const backdrop = page.locator(".spheres");
  await expect(backdrop).toHaveCount(1);
  await expect(backdrop).not.toHaveAttribute("data-vivid");
  await page.locator("main").evaluate((el) => { el.style.minHeight = "2000px"; });
  await backdrop.evaluate((el) => { (el as HTMLElement).dataset.first = ""; });
  await page.evaluate(() => { scrollTo({ top: 500, behavior: "instant" }); });
  expect(await backdrop.evaluate((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width === document.documentElement.clientWidth, height === innerHeight]; })).toEqual([0, 0, true, true]);
  await sub(page).getByRole("link", { name: "Task" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Task");
  await expect(backdrop).toHaveAttribute("data-first", "");
  await expect(backdrop).toHaveCount(1);
  expect(await page.evaluate(() => document.querySelector("[role=region][aria-label^='Thông báo']")!.parentElement === document.body)).toBe(true);
});

test("the bar stays 12 px from the top, with a soft band only once the page is scrolled", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await open(page, "/today");
  const bar = page.locator(".top-bar__body"), band = page.locator(".top-bar .scroll-edge");
  await page.locator("main").evaluate((el) => { el.style.minHeight = "2000px"; });
  await expect(band).toHaveCSS("opacity", "0");
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(300);
  const box = (await bar.boundingBox())!;
  expect([box.y, box.height]).toEqual([12, 60]);
  await expect(band).toHaveCSS("opacity", "1");
});

test("the page is at most 1480 px wide and does not scroll when its panel fills the screen", async ({ page }) => {
  for (const [width, height] of [[1920, 1000], [1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, "/tasks");
    const [main, bar, panel] = await Promise.all(["main", ".top-bar__body", "main section"].map(async (part) => (await page.locator(part).first().boundingBox())!));
    expect(main!.width).toBe(Math.min(width, 1480));
    if (width >= 768) expect([bar!.x, bar!.width]).toEqual([panel!.x, panel!.width]);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${width}`).toBeLessThanOrEqual(0);
  }
});

test("the theme button changes the theme, which stays after a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "/today");
  const button = page.getByRole("button", { name: "Đổi giao diện sáng hoặc tối" });
  await button.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await button.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("the new theme spreads from the button, also after fast clicks, and at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "/today");
  const html = page.locator("html"), button = page.getByRole("button", { name: "Đổi giao diện sáng hoặc tối" });
  const spreads = () => page.evaluate(() => document.getAnimations().some((a) => (a as CSSAnimation).animationName === "theme-spread"));
  const box = (await button.boundingBox())!;
  await button.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect.poll(spreads).toBe(true);
  expect(await html.evaluate((el) => el.style.getPropertyValue("--spread-at"))).toBe(`${box.x + box.width / 2}px ${box.y + box.height / 2}px`);
  await button.click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(html).not.toHaveAttribute("data-spread");
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await button.click();
  expect(await html.getAttribute("data-theme")).toBe("dark");
  expect(await spreads()).toBe(false);
});

test("below 768 px the menu is the tab bar: 62 px high, five tabs, the rest under Thêm", async ({ page }) => {
  await page.setViewportSize({ width: 767, height: 800 });
  await open(page, "/today");
  await expect(menu(page)).toBeHidden();
  await page.setViewportSize({ width: 360, height: 780 });
  const bar = page.locator(".tab-bar__body"), pill = bar.locator(".nav-pill"), today = bar.getByRole("link", { name: "Hôm nay" });
  expect((await bar.boundingBox())!).toMatchObject({ x: 12, height: 62, y: 780 - 62 - 14 });
  await expect(bar.locator(".tab-bar__item")).toHaveText(["Hôm nay", "Lịch", "Task", "Hub", "Thêm"]);
  // No name is cut off.
  expect(await bar.locator("a span, button span").evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).length)).toBe(0);
  await expect(today).toHaveAttribute("aria-current", "page");
  await expect(pill).toHaveCSS("height", "52px");
  // The pill lies under the names.
  expect(await today.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })).toBe(true);
  // In the bar at the top, all of them large enough for a finger.
  const tools = page.locator(".top-bar").getByRole("button");
  await expect(tools.locator("visible=true")).toHaveCount(4);
  for (const name of [/^Tìm nhanh/, /^Thêm nhanh/, /^Thông báo/, /^Tài khoản của/]) expect((await page.locator(".top-bar").getByRole("button", { name }).boundingBox())!).toMatchObject({ width: 44, height: 44 });

  await bar.getByRole("button", { name: "Thêm màn hình khác" }).click();
  const sheet = page.getByRole("dialog", { name: "Màn hình khác" });
  await expect(sheet.getByRole("link")).toHaveText(["Tổng quan", "Tuần", "Ghi chú", "Môn học", "Kế hoạch học", "Lịch thi", "Mục tiêu", "Timer", "Thống kê", "Hướng dẫn"]);
  await sheet.getByRole("link", { name: "Ghi chú" }).click();
  await expect(page).toHaveURL("/notes");
  await expect(bar.locator("[aria-current]")).toHaveText("Thêm");
  await page.setViewportSize({ width: 768, height: 800 });
  await expect(bar).toBeHidden();
  await expect(menu(page)).toBeVisible();
});

for (const glass of ["bent", "frosted"] as const) {
  test.describe(`${glass} glass`, () => {
    test.use({ ...(glass === "frosted" ? { userAgent: FIREFOX } : {}), reducedMotion: "reduce" } as object);
    for (const colorScheme of ["light", "dark"] as const) {
      test(`every size is readable and accessible, ${colorScheme}`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.emulateMedia({ colorScheme });
        for (const path of ["/today", "/settings"]) for (const size of [360, 768, 1024, 1440]) {
          const where = `${path} ${size} px`;
          await page.setViewportSize({ width: size, height: size === 360 ? 780 : 900 });
          await open(page, path);
          await still(page);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
          expect(await page.evaluate(() => [...document.querySelectorAll(".glass:not([data-flat])")].filter((el) => el.checkVisibility()).length)).toBeLessThanOrEqual(15);
          for (const amount of [0.5, 1, 2]) { // the clear end, the default and the tinted end
            await page.evaluate((value) => document.documentElement.style.setProperty("--glass-amount", String(value)), amount);
            expect(tooLow(await contrastOnScreen(page, BARS), `${where} at ${amount}`)).toEqual([]);
            // What lies half under a bar is about to be scrolled out from under it, so the page is measured without the bars.
            const bare = await page.addStyleTag({ content: `:is(${BARS}) { visibility: hidden }` });
            expect(tooLow(await contrastOnPage(page, "main"), `${where} at ${amount}`)).toEqual([]);
            await bare.evaluate((el) => (el as Element).remove());
          }
          const { violations } = await new AxeBuilder({ page }).analyze();
          expect(violations.map((v) => `${where} ${v.id}`)).toEqual([]);
        }
      });
    }
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the header and the tab bar stay readable while text scrolls under them, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, "/today");
    await page.locator("main").evaluate((el) => {
      for (let i = 0; i < 80; i++) el.append(Object.assign(document.createElement("p"), { textContent: "Giải tích 2, chương 5: tích phân bội và ứng dụng", style: "font-weight:700" }));
    });
    for (const y of [300, 311, 317]) {
      await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
      await page.waitForTimeout(150);
      expect(tooLow(await contrastOnScreen(page, BARS), `at ${y}`)).toEqual([]);
    }
  });
}

test("with forced colours the open screen can still be seen", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, "/today");
  const link = page.getByRole("navigation", { name: "Kế hoạch" }).getByRole("link", { name: "Hôm nay" });
  const [fill, highlight] = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.cssText = "forced-color-adjust:none;background:Highlight";
    return [getComputedStyle(document.querySelector(".nav-pill")!).backgroundColor, getComputedStyle(probe).backgroundColor];
  });
  expect(fill).toBe(highlight);
  await expect(link).toBeVisible();
});

test("a page comes in from the side of its screen, and Back and reduced motion go without", async ({ page }) => {
  await open(page, "/today");
  // What the running transitions are called; the classes are what shell.css gives a movement to.
  await page.evaluate(() => {
    const seen: string[] = Object.assign(window, { moves: [] }).moves, real = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: Parameters<typeof real>[0]) => {
      const transition = real(update);
      void transition.ready.then(() => { for (const run of document.getAnimations()) {
        const effect = run.effect as KeyframeEffect;
        if ((run as CSSAnimation).animationName === "page-move") { const [from] = effect.getKeyframes(); seen.push(`${from!.translate} ${from!.scale}`); }
      } });
      return transition;
    }) as typeof real;
  });
  const moves = () => page.evaluate(() => (window as unknown as { moves: string[] }).moves.splice(0));
  const link = (name: string) => page.locator(".top-bar__nav, .sub-nav").getByRole("link", { name, exact: true });
  const title = page.getByRole("heading", { level: 1 });
  await link("Học tập").click();
  await expect(title).toHaveText("Môn học");
  await expect.poll(moves).toEqual([expect.stringMatching(/^28px/)]);
  await link("Tổng quan").click();
  await expect(title).toHaveText("Tổng quan");
  await expect.poll(moves).toEqual([expect.stringMatching(/^-28px/)]);
  await page.goBack();
  await expect(title).toHaveText("Môn học");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await link("Kế hoạch").click();
  await expect(title).toHaveText("Hôm nay");
  expect(await moves()).toEqual([]);
});

test("the shade under a title stays clear of the row of screens, which a page on its way would dim", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const path of ["/today", "/calendar", "/subjects", "/exams"]) {
    await open(page, path);
    const row = (await page.locator(".sub-nav > ul").boundingBox())!;
    for (const part of await page.locator("main .on-backdrop").all()) {
      const box = (await part.boundingBox())!, beside = box.x + box.width + 26 <= row.x || box.x - 26 >= row.x + row.width;
      expect(beside || box.y - 18 >= row.y + row.height, path).toBe(true);
    }
  }
});
