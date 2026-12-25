import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { contrastOnScreen, tooLow } from "./contrast";

// The date, time, search and text fields, on the playground of the development server.
const errors = new WeakMap<Page, string[]>();
test.use({ locale: "en-US", timezoneId: "America/New_York" }); // neither may show
test.beforeEach(async ({ page }) => {
  const seen: string[] = [];
  errors.set(page, seen);
  page.on("console", (m) => m.type() === "error" && seen.push(m.text()));
  page.on("pageerror", (e) => seen.push(String(e)));
  await page.goto("/ui-playground");
  await expect(page.locator("defs filter").first()).toBeAttached();
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

const date = (page: Page) => page.getByRole("textbox", { name: "Ngày nộp" });
const time = (page: Page) => page.getByRole("textbox", { name: "Giờ nộp" });
const calendar = (page: Page) => page.getByRole("dialog", { name: "Ngày nộp" });

test("a date is shown day first and can be typed", async ({ page }) => {
  await expect(date(page)).toHaveValue("28/12/2026");
  await date(page).fill("1/2/2027");
  await expect(date(page)).toHaveValue("1/2/2027"); // untouched while typing
  await date(page).blur();
  await expect(date(page)).toHaveValue("01/02/2027");
  await date(page).fill("31/02/2027");
  await expect(date(page)).toHaveAccessibleDescription(/^Ví dụ/); // no complaint before the person is done
  await date(page).blur();
  await expect(date(page)).toHaveAccessibleDescription("Nhập ngày theo dạng 28/12/2026.");
  await expect(date(page)).toHaveValue("31/02/2027");
});

test("the calendar works with the keyboard alone and gives the focus back", async ({ page }) => {
  const opener = page.getByRole("button", { name: "Ngày nộp: mở lịch" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(calendar(page).getByRole("button", { name: "Thứ Hai, 28 tháng 12, 2026" })).toBeFocused();
  await expect(calendar(page).getByRole("columnheader")).toHaveText(["T2", "T3", "T4", "T5", "T6", "T7", "CN"]);
  await expect(calendar(page).locator("[aria-current=date]")).toHaveAccessibleName("Thứ Năm, 24 tháng 12, 2026");
  await page.keyboard.press("ArrowDown");
  await expect(calendar(page).getByRole("button", { name: "Thứ Hai, 4 tháng 1, 2027" })).toBeFocused();
  await page.keyboard.press("PageDown");
  await page.keyboard.press("End");
  await expect(calendar(page).getByRole("button", { name: "Chủ nhật, 7 tháng 2, 2027" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(calendar(page)).toHaveCount(0);
  await expect(date(page)).toHaveValue("07/02/2027");
  await expect(opener).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(calendar(page)).toHaveCount(0);
  await expect(date(page)).toHaveValue("07/02/2027");
  await page.keyboard.press("Enter");
  await calendar(page).getByRole("button", { name: "Bỏ ngày" }).click();
  await expect(date(page)).toHaveValue("");
});

test("a time is on 24 hours, typed or picked", async ({ page }) => {
  await expect(time(page)).toHaveValue("14:30");
  await time(page).fill("9h");
  await time(page).blur();
  await expect(time(page)).toHaveValue("09:00");
  await page.getByRole("button", { name: "Giờ nộp: chọn giờ" }).click();
  const panel = page.getByRole("dialog", { name: "Giờ nộp" });
  await panel.getByRole("radio", { name: "21" }).click();
  await panel.getByRole("radio", { name: "45" }).click();
  await panel.getByRole("button", { name: "Xong" }).click();
  await expect(time(page)).toHaveValue("21:45");
  await time(page).fill("25:00");
  await time(page).blur();
  await expect(time(page)).toHaveAccessibleDescription("Nhập giờ theo dạng 14:30.");
});

test("the search field filters and is cleared by its cross and by Escape", async ({ page }) => {
  const field = page.getByRole("searchbox", { name: "Tìm bài giảng" });
  await field.fill("tích phân");
  await expect(page.getByText("Tích phân bội", { exact: true })).toBeVisible();
  await expect(page.getByText("Giới hạn và liên tục")).toHaveCount(0);
  await page.getByRole("button", { name: "Xóa từ khóa" }).click();
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  await field.fill("đạo");
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue("");
});

test("the text area grows with its text, up to a limit", async ({ page }) => {
  const box = page.getByLabel("Ghi chú", { exact: true }).last();
  const height = () => box.evaluate((el) => el.clientHeight);
  const before = await height();
  await box.fill("dòng\n".repeat(8));
  expect(await height()).toBeGreaterThan(before);
  await box.fill("dòng\n".repeat(60));
  expect(await height()).toBeLessThanOrEqual(288);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`fields and panels are readable and accessible, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: 780 });
      for (const name of ["Ngày nộp: mở lịch", "Giờ nộp: chọn giờ"]) {
        const opener = page.getByRole("button", { name });
        await opener.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(200);
        expect(tooLow(await contrastOnScreen(page, ".glass:has([type=search])"), `${width}`)).toEqual([]);
        await opener.click();
        await expect(page.locator(".overlay")).toBeVisible();
        await page.waitForTimeout(100);
        expect(tooLow(await contrastOnScreen(page, ".overlay"), `${width} ${name}`)).toEqual([]);
        const box = (await page.locator(".overlay").boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        const { violations } = await new AxeBuilder({ page }).include(".overlay").analyze();
        expect(violations.map((v) => `${width} ${name} ${v.id}`)).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(page.locator(".overlay")).toHaveCount(0);
      }
    }
  });
}
