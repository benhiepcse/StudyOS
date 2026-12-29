import { expect, test, type Page } from "@playwright/test";
import { ARTICLES } from "../../src/modules/guide/definitions";
import { selectorOf } from "../../src/modules/guide/targets";
import type { ProgressDTO } from "../../src/modules/guide/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// The guide, on the production build with the real API.
test.use({ locale: "vi-VN" });
test.afterAll(removeUsers);
test.beforeEach(async ({ context, baseURL }) => { await signIn(context, baseURL!); });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).locator("visible=true");
const tour = (page: Page) => page.getByRole("dialog");
const progress = (page: Page) => call<ProgressDTO[]>(page, "GET", "/guides/progress");
/** The lit part lies around the one that the step is about. */
const lit = (page: Page, target: string) => expect.poll(() => page.evaluate(({ selector }) => {
  const el = [...document.querySelectorAll(selector)].find((one) => one.checkVisibility({ visibilityProperty: true }) && one.getBoundingClientRect().width > 0);
  const spot = document.querySelector(".tour__spot[data-on]")?.getBoundingClientRect(), at = el?.getBoundingClientRect();
  return !!spot && !!at && spot.left <= at.left + 1 && spot.top <= Math.max(at.top, 4) + 1 && spot.right >= Math.min(at.right, innerWidth - 4) - 1;
}, { selector: selectorOf(target) }), { message: target }).toBe(true);

test("someone new is invited once; the walk lights each part, and can be left and taken up again", async ({ page }) => {
  await open(page, "/dashboard");
  const sent = writes(page);
  await button(page, "Xem giới thiệu").click();
  await expect(tour(page)).toContainText("Bước 1/5");
  await expect(button(page, "Tiếp")).toBeFocused();
  await lit(page, "menu");
  await page.keyboard.press("Enter");
  await expect(tour(page)).toContainText("Bước 2/5");
  await lit(page, "search");
  await button(page, "Quay lại").click();
  await expect(tour(page)).toContainText("Bước 1/5");
  await button(page, "Tiếp").click();
  await button(page, "Tiếp").click();
  await page.keyboard.press("Escape");
  await expect(tour(page)).toHaveCount(0);
  await expect(page.getByText("Mới dùng StudyOS?")).toHaveCount(0);
  await expect.poll(() => sent.map(({ path }) => path)).toEqual(["/guides/lam-quen/progress"]);

  await open(page, "/guide/lam-quen");
  await button(page, "Xem tiếp").click();
  await expect(tour(page)).toContainText("Bước 3/5");
  await lit(page, "add");
  await button(page, "Tiếp").click();
  await button(page, "Tiếp").click();
  await button(page, "Xong").click();
  await expect.poll(async () => (await progress(page))[0]?.status).toBe("completed");
  await open(page, "/guide");
  await expect(page.getByRole("link", { name: /Làm quen với StudyOS.*Đã xem/ })).toBeVisible();
});

test("“Để sau” is not asked again", async ({ page }) => {
  await open(page, "/dashboard");
  await button(page, "Để sau").click();
  await expect(page.getByText("Mới dùng StudyOS?")).toHaveCount(0);
  await expect.poll(async () => (await progress(page))[0]?.status).toBe("skipped");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ba bước để bắt đầu" })).toBeVisible();
  await expect(page.getByText("Mới dùng StudyOS?")).toHaveCount(0);
});

test("the help button leads from the page to its articles, and search needs no accents", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "/exams");
  await button(page, "Cách dùng trang này").click();
  await expect(tour(page)).toContainText("Lịch thi · Bước 1/2");
  await tour(page).getByRole("link", { name: "Tất cả hướng dẫn" }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Về trang Lịch thi" }).getByRole("link")).toHaveText(["Theo dõi lịch thi", "Lập kế hoạch ôn thi"]);
  const search = page.getByRole("searchbox", { name: "Bạn muốn làm gì?" });
  await search.fill("chuong am bao");
  await expect(page.getByRole("region", { name: "Kết quả" }).getByRole("link").first()).toContainText("Ba kiểu đồng hồ của Timer");
  await search.fill("xyz");
  await expect(page.getByRole("region", { name: "Kết quả" }).getByText("Không tìm thấy bài nào").last()).toBeVisible();
  await search.fill("google meet");
  await page.getByRole("link", { name: /Lịch nhóm và link họp/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lịch nhóm và link họp");
  await expect(page.getByRole("link", { name: "Mở trang Hub" })).toBeVisible();
});

test("a phone finds the guide under “Thêm”", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page, "/today");
  await button(page, "Thêm màn hình khác").click();
  await page.getByRole("dialog").getByRole("link", { name: "Hướng dẫn" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hướng dẫn");
});

for (const width of [360, 1440]) test(`every part that is shown exists at ${width}, and nothing but the progress is written`, async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width, height: 800 });
  await open(page, "/subjects");
  await call(page, "POST", "/subjects", { name: "Toán", color: "courses", newSemester: { name: "Học kỳ 1" } });
  const sent = writes(page);
  for (const { id, tour: steps } of ARTICLES) {
    if (!steps) continue;
    await open(page, `/guide/${id}`);
    await button(page, "Chỉ cho tôi").click();
    for (const [i, step] of steps.entries()) {
      await expect(tour(page).getByRole("listitem").first()).toBeVisible();
      await expect(tour(page)).toContainText(step.title);
      if (step.target === "screens" && width === 360) await expect(tour(page)).toContainText("không hiện trên màn hình của bạn", { timeout: 8000 });
      else if (step.target) await lit(page, step.target);
      // Once it has come to rest beside the part.
      await expect.poll(async () => { const box = (await tour(page).boundingBox())!; return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 800; }, { message: `${id} ${i}: inside the screen` }).toBe(true);
      await button(page, i === steps.length - 1 ? "Xong" : "Tiếp").click();
    }
    await expect(tour(page)).toHaveCount(0);
  }
  expect(sent.filter(({ path }) => !/^\/guides\/[a-z-]+\/progress$/.test(path))).toEqual([]);
});

test("the page behind a tour cannot be pressed", async ({ page }) => {
  await open(page, "/guide/task");
  await button(page, "Chỉ cho tôi").click();
  await lit(page, "task-add");
  const at = (await page.locator(selectorOf("task-add")).boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(tour(page)).toHaveCount(1);
  await expect(tour(page)).toContainText("Bước 1/3");
});

for (const colorScheme of ["light", "dark"] as const) for (const [width, height] of [[360, 780], [768, 900], [1440, 900]] as const) {
  test(`the guide is readable at ${width}, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    const picture = (name: string) => page.screenshot({ path: `docs/screenshots/guide/${name}-${width}-${colorScheme}.png` });
    await open(page, "/guide");
    await expect(page.getByRole("link", { name: "Quản lý task" })).toBeVisible();
    await picture("list");
    await looksRight(page, `list ${width}`);
    await open(page, "/guide/diem");
    await page.locator("main img:visible").evaluate((img: HTMLImageElement) => { img.loading = "eager"; return img.decode(); });
    await picture("article");
    await looksRight(page, `article ${width}`);
    await open(page, "/dashboard");
    await expect(button(page, "Để sau")).toBeVisible();
    await looksRight(page, `invite ${width}`);
    await picture("invite");
    await button(page, "Xem giới thiệu").click();
    await lit(page, "menu");
    await page.waitForTimeout(400);
    await picture("tour");
    await looksRight(page, `tour ${width}`, ".tour__panel");
  });
}
