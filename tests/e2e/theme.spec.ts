import { expect, test, type Page } from "@playwright/test";

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const LIGHT = "rgb(248, 249, 253)";
const DARK = "rgb(17, 19, 38)";

test("a saved theme wins over the system and survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/ui-playground");
  expect(await background(page)).toBe(DARK);

  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await background(page)).toBe(LIGHT);

  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  expect(await background(page)).toBe(DARK);
});
