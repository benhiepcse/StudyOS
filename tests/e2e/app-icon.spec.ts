import { expect, test } from "@playwright/test";

// The reference images were taken with the icon and glass engine of commit 43b7282; update them only when the look of the
// icon changes on purpose.
for (const theme of ["light", "dark"] as const) for (const forced of [false, true]) {
  test(`the app icon keeps its look in ${theme}${forced ? ", chosen against the system theme" : ""}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: (theme === "light") !== forced ? "light" : "dark" });
    if (forced) await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await page.goto("/ui-playground");
    // Out of the page's layout, so that only the icon and its picture decide the pixels.
    await page.addStyleTag({ content: "[data-testid=app-icon] { position: fixed !important; left: 0; top: 0; width: 800px; z-index: 99; border-radius: 0 !important }" });
    const demo = page.getByTestId("app-icon");
    for (const backdrop of ["scene", "grid"]) for (const size of ["160", "64"]) {
      await page.getByRole("switch", { name: "Đặt trên lưới" }).setChecked(backdrop === "grid", { force: true });
      await page.getByRole("switch", { name: "Cỡ nhỏ" }).setChecked(size === "64", { force: true });
      await expect(demo.locator(".app-icon__disc .glass__optic").first()).toHaveAttribute("style", /--glass-filter/);
      await expect(demo).toHaveScreenshot(`app-icon-${theme}-${backdrop}-${size}.png`);
    }
  });
}
