import { expect, test, type Page } from "@playwright/test";
import { contrastOnPage, contrastOnScreen, tooLow } from "./contrast";

const FIREFOX = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0";
const setAmount = async (page: Page, amount: string) => {
  await page.getByRole("slider", { name: "Độ đục" }).fill(amount);
  await expect(page.locator("output").nth(1)).toHaveText(`${Number(amount) * 100}%`);
};
const setModule = async (page: Page, module: string) => {
  await page.getByRole("combobox", { name: "Màu theo module" }).click();
  await page.getByRole("option", { name: module, exact: true }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
};
const settle = (page: Page, selector: string) => page.locator(selector).last().evaluate((el) =>
  Promise.all(el.getAnimations({ subtree: true }).filter((a) => a.effect!.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));

for (const glass of ["bent", "frosted"] as const) test.describe(`${glass} glass`, () => {
  // The frosted version is what every browser without SVG backdrop filters gets.
  test.use(glass === "frosted" ? { userAgent: FIREFOX } : {});

  const open = async (page: Page) => {
    await page.goto("/ui-playground");
    // Both appear when React has taken over the page.
    await expect(page.locator(glass === "frosted" ? "html.glass-frost-only" : "defs filter").first()).toBeAttached();
  };
  for (const theme of ["light", "dark"] as const) {

    test(`the playground is readable in ${theme}, from the clear to the tinted end`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await open(page);
      const low: string[] = [];
      for (const module of ["Tổng quan", "Tài liệu", "Kỳ thi"]) {
        await setModule(page, module);
        for (const amount of ["0.5", "1", "2"]) {
          await setAmount(page, amount);
          const list = await contrastOnPage(page, "main");
          expect(list.length).toBeGreaterThan(80);
          low.push(...tooLow(list, `${module} ×${amount}`));
        }
      }
      expect([...new Set(low)]).toEqual([]);
    });

    test(`overlays are readable over a busy page in ${theme}`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await open(page);
      const low: string[] = [];
      const measure = async (where: string, scope = ".overlay") => {
        await settle(page, scope);
        await page.waitForTimeout(100);
        const list = await contrastOnScreen(page, scope);
        expect(list.length, where).toBeGreaterThan(0);
        low.push(...tooLow(list, where));
      };
      for (const amount of ["0.5", "1", "2"]) {
        await setAmount(page, amount);
        for (const [name, opener] of [
          ["dialog", page.getByRole("button", { name: "Thêm task" }).last()],
          ["confirmation", page.getByRole("button", { name: "Xóa task" }).last()],
          ["sheet", page.getByRole("button", { name: "Thêm môn học" })],
          ["menu", page.getByRole("button", { name: "Tùy chọn task" })],
          ["popover", page.getByRole("button", { name: "Bộ lọc" })],
          ["select", page.getByRole("combobox", { name: "Phòng học" })],
        ] as const) {
          // Near the bottom of the screen: popups open upwards, over the cards and their text.
          await opener.evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
          await opener.click();
          await measure(`${name} ×${amount}`);
          await page.keyboard.press("Escape");
          await expect(page.locator(".overlay")).toHaveCount(0);
        }
        // Tooltips and toasts over a solid button, a row of status badges and the picture of the icon demo.
        await page.getByRole("button", { name: "Rê chuột vào đây" }).hover();
        await expect(page.getByRole("tooltip")).toBeAttached();
        await measure(`tooltip ×${amount}`);
        await page.mouse.move(0, 0);
        for (const target of ["Có nút hoàn tác", "Báo lỗi", "Đã lưu"]) await page.getByRole("button", { name: target, exact: true }).click();
        for (const over of ["[data-testid=app-icon]", ".badge"]) {
          await page.locator(over).last().evaluate((el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
          await measure(`toast over ${over} ×${amount}`, ".toast");
        }
        await open(page);
      }
      expect([...new Set(low)]).toEqual([]);
    });
  }
});
