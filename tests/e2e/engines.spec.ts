import { expect, test, type Locator } from "@playwright/test";
import { contrastOnScreen, tooLow } from "./contrast";

// Firefox and WebKit cannot bend the page behind an element, so they show the frosted version. Playwright's WebKit on
// Windows is close to Safari but is not Safari on an iPhone.
// Not toBeFocused(): a headless Firefox window does not always count as active.
const hasFocus = (control: Locator) => expect.poll(() => control.evaluate((el) => el === document.activeElement)).toBe(true);

for (const theme of ["light", "dark"] as const) {
  test(`the frosted version works in ${theme}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/ui-playground");
    await expect(page.locator("html")).toHaveClass(/glass-frost-only/, { timeout: 15_000 });
    await expect(page.locator("defs filter")).toHaveCount(0);
    expect(await page.getByTestId("elevated").locator(".glass__optic").evaluate((el) => {
      const style = getComputedStyle(el);
      return style.backdropFilter || style.getPropertyValue("-webkit-backdrop-filter");
    })).toContain("blur(24px)");
    expect(tooLow(await contrastOnScreen(page, "main"))).toEqual([]);

    const opener = page.getByRole("button", { name: "Thêm task" }).last();
    await opener.focus();
    await page.keyboard.press("Enter");
    await hasFocus(page.getByLabel("Tên task"));
    expect(tooLow(await contrastOnScreen(page, "[role=dialog]"))).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await hasFocus(opener);

    // Safari does not focus a button that is pressed with the mouse; the focus has to return to it all the same.
    await opener.evaluate((el) => (el as HTMLElement).blur());
    await opener.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await hasFocus(opener);

    // Nor inside a dialog, where it focuses the panel instead.
    await opener.click();
    const remind = page.getByRole("dialog", { name: "Thêm task" }).getByRole("checkbox");
    await remind.evaluate((el) => el.addEventListener("click", () => {
      [...document.querySelectorAll("button")].filter((b) => b.textContent === "Xóa task").at(-1)!.click();
    }));
    await remind.click();
    await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Xóa task này?" })).toHaveCount(0);
    await hasFocus(remind);
    expect(errors).toEqual([]);
  });
}
