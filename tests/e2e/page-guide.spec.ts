import { expect, test, type Page } from "@playwright/test";
import type { SubjectDTO } from "../../src/modules/academic/service";
import { PAGE_GUIDES, pageGuide } from "../../src/modules/guide/pages";
import { selectorOf } from "../../src/modules/guide/targets";
import { bodyOf } from "../../src/modules/notes/domain";
import type { PreviewDTO } from "../../src/modules/study-plan/domain";
import { START_SETTINGS } from "../../src/modules/study-plan/templates";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";
import { inDays, term } from "./term";

// The help button on every page: it shows that page, part by part, and changes nothing.
test.use({ timezoneId: "Asia/Ho_Chi_Minh", locale: "vi-VN" });
test.afterAll(removeUsers);

const panel = (page: Page) => page.locator(".tour__panel");
const help = (page: Page) => page.getByRole("button", { name: "Cách dùng trang này" });
/** Phones and tablets have it in the menu of the account. */
async function ask(page: Page) {
  if (await help(page).isVisible()) return help(page).click();
  await page.getByRole("button", { name: /^Tài khoản của/ }).click();
  await page.getByRole("menuitem", { name: "Cách dùng trang này" }).click();
}
const settled = (page: Page) => expect(page.locator("main [role=status][aria-busy=true]")).toHaveCount(0);
const lit = (page: Page, target: string) => page.evaluate((selector) => {
  const el = [...document.querySelectorAll(selector)].find((one) => one.checkVisibility({ visibilityProperty: true }) && one.getBoundingClientRect().width > 0);
  const spot = document.querySelector(".tour__spot[data-on]")?.getBoundingClientRect(), at = el?.getBoundingClientRect();
  return !!spot && !!at && at.bottom > 0 && at.top < innerHeight && spot.left <= Math.max(at.left, 4) + 1 && spot.top <= Math.max(at.top, 4) + 1 && spot.right >= Math.min(at.right, innerWidth - 4) - 1;
}, selectorOf(target));

/** Goes through what the page says about itself, and returns the parts that were shown. */
async function walk(page: Page, width: number, height: number) {
  const { pathname, search } = new URL(page.url()), guide = pageGuide(pathname, new URLSearchParams(search).get("tab"))!, shown: string[] = [];
  await ask(page);
  for (;;) {
    await expect(panel(page)).toContainText(`${guide.name} · Bước ${shown.length + 1}/`);
    const title = await panel(page).getByRole("heading").textContent(), step = guide.steps.find((one) => one.title === title)!;
    await expect.poll(() => lit(page, step.target), { message: `${pathname}${search}: ${title}` }).toBe(true);
    // Once it has come to rest beside the part.
    await expect.poll(async () => { const box = (await panel(page).boundingBox())!; return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height; }, { message: `${pathname} ${title}: inside the screen` }).toBe(true);
    // And stays there.
    const goals = await panel(page).evaluate(async (el: HTMLElement) => { const seen = new Set<string>(); for (let i = 0; i < 12; i++) { await new Promise(requestAnimationFrame); seen.add(el.style.translate); } return [...seen]; });
    expect(goals, `${pathname} ${title}`).toHaveLength(1);
    shown.push(`${guide.path}?${guide.tab ?? ""} ${title}`);
    const last = await panel(page).getByRole("button", { name: "Xong" }).isVisible();
    await panel(page).getByRole("button", { name: last ? "Xong" : "Tiếp" }).click();
    if (last) break;
  }
  await expect(panel(page)).toHaveCount(0);
  return shown;
}

async function seed(page: Page) {
  const math = await call<SubjectDTO>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  await call(page, "POST", "/topics/paste", { subjectId: math.id, text: "Chương 1. Giới hạn\n- Giới hạn hàm số\n- Đạo hàm" });
  const task = await call<{ id: string }>(page, "POST", "/tasks", { title: "Làm bài tập", subjectId: math.id, due: { date: inDays(0) } });
  await call(page, "POST", "/tasks", { title: "Nộp bài trễ", subjectId: math.id, due: { date: inDays(-2) } });
  await call(page, "POST", "/exams", { subjectId: math.id, title: "Thi giữa kỳ", start: { date: inDays(12), time: "08:00" }, durationMin: 90 });
  const fresh = await call<SubjectDTO>(page, "POST", "/subjects", { name: "Vật lý", color: "exams", semesterId: math.semesterId });
  await call(page, "POST", "/topics/paste", { subjectId: fresh.id, text: "Chương 1. Động học\n- Chuyển động thẳng\n- Chuyển động tròn" });
  await call(page, "POST", "/notes", { body: bodyOf("Ôn thi\nPhạm vi: chương 1") });
  const topics = await call<{ id: string; parentId: string | null }[]>(page, "GET", `/topics?subjectId=${math.id}`);
  const draft = { subjectId: math.id, examId: null, title: "Học Toán", startDate: inDays(1), endDate: inDays(14), lessonIds: topics.filter(({ parentId }) => parentId).map(({ id }) => id), minutes: [], settings: START_SETTINGS };
  const { now, hash } = await call<PreviewDTO>(page, "POST", "/study-plans/preview", draft);
  const plan = await call<{ id: string }>(page, "POST", "/study-plans", { ...draft, now, hash });
  return { math: math.id, fresh: fresh.id, task: task.id, plan: plan.id };
}

type Seeded = Awaited<ReturnType<typeof seed>> & { hub: string };
/** The pages in parts that run side by side; a function opens a page that needs more than an address. */
const PARTS: Record<string, (ids: Seeded) => (string | ((page: Page) => Promise<unknown>))[]> = {
  planner: ({ task }) => ["/dashboard", "/today", "/calendar", "/week", "/tasks", `/tasks/${task}`, "/notes", async (page) => {
    await page.getByRole("region", { name: "Danh sách ghi chú" }).getByRole("button", { name: /^Ôn thi/ }).click();
    await expect(page.getByRole("toolbar", { name: "Định dạng" })).toBeVisible();
  }],
  study: ({ math, plan, fresh }) => ["/subjects", `/subjects/${math}`, `/subjects/${math}?tab=grades`, "/study-plans", `/study-plans/${plan}`, "/exams", "/goals", async (page) => {
    await open(page, `/study-plans/new?subject=${fresh}`);
    await expect(page.getByText(/^Đã chọn [1-9]/)).toBeVisible();
  }, async (page) => {
    await page.locator("main").getByRole("button", { name: "Tiếp tục", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Khi nào học" })).toBeVisible();
  }, async (page) => {
    await page.locator("main").getByRole("button", { name: "Xem trước", exact: true }).click();
    await expect(page.getByRole("heading", { name: /^\d+ phiên/ })).toBeVisible();
  }],
  hub: ({ hub }) => ["/hubs", `/hubs/${hub}`, ...["plan", "board", "calendar", "timeline", "insight", "members", "votes", "activity"].map((tab) => `/hubs/${hub}?tab=${tab}`)],
  rest: () => ["/focus", "/insights", "/settings"],
};

for (const [width, height] of [[1440, 900], [360, 780]] as const) for (const [name, pages] of Object.entries(PARTS)) test(`every page shows how it is used: ${name} at ${width}`, async ({ page, context, browser, baseURL }) => {
  test.setTimeout(180_000);
  let hub = "";
  if (name === "hub") {
    const made = await term(browser, baseURL!);
    hub = made.id;
    await context.addCookies(await made.a.context.cookies());
  } else await signIn(context, baseURL!);
  await page.setViewportSize({ width, height });
  await open(page, "/today");
  const ids = { ...await seed(page), hub }, shown = new Set<string>(), seen = new Set<string>(), sent = writes(page);
  for (const to of pages(ids)) {
    if (typeof to === "string") await open(page, to); else await to(page);
    await settled(page);
    for (const one of await walk(page, width, height)) { shown.add(one); seen.add(one.slice(0, one.indexOf(" "))); }
  }
  // The preview of a plan is asked for by a POST that keeps nothing.
  expect(sent.filter(({ path }) => path !== "/study-plans/preview")).toEqual([]);
  const never = PAGE_GUIDES.flatMap(({ path, tab, steps }) => steps.map(({ title }) => `${path}?${tab ?? ""} ${title}`)).filter((one) => seen.has(one.slice(0, one.indexOf(" "))) && !shown.has(one));
  // Only what needs a state of its own: a finished session, a warning, a vote that is over, hours of a subject, a screen of another width.
  if (width === 1440) expect(never.filter((one) => !/Phiên học vừa rồi|Cảnh báo|Đã kết thúc|Theo tuần|Ba bước để bắt đầu|Theo môn/.test(one))).toEqual([]);
  else console.log(name, width, never);
});

test("someone new gets help on empty pages", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await signIn(context, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/dashboard", "/today", "/calendar", "/tasks", "/notes", "/subjects", "/study-plans", "/exams", "/goals", "/hubs", "/focus", "/insights"]) {
    await open(page, path);
    await settled(page);
    expect((await walk(page, 1440, 900)).length, path).toBeGreaterThan(1);
  }
});

test("Escape and Back end the help, and the guide itself has none", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/insights");
  await page.getByRole("link", { name: "Kế hoạch", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hôm nay");
  await help(page).click();
  await expect(panel(page)).toBeVisible(); // it waits for a page that is still loading
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await help(page).click();
  await expect(panel(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thống kê");
  await expect(panel(page)).toHaveCount(0);
  await page.goto("/guide");
  await expect(help(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Hướng dẫn dùng app" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) for (const width of [360, 1440]) test(`the help on Ghi chú is readable at ${width}, ${colorScheme}`, async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
  await page.setViewportSize({ width, height: 800 });
  await open(page, "/notes");
  await call(page, "POST", "/notes", { body: bodyOf("Ôn thi\nPhạm vi: chương 1") });
  await open(page, "/notes");
  await settled(page);
  await ask(page);
  await page.getByRole("button", { name: "Tiếp", exact: true }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `docs/screenshots/guide/page-${width}-${colorScheme}.png` });
  await looksRight(page, `page guide ${width}`, ".tour__panel");
});
