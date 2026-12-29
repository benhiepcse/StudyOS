import { expect, test } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { looksRight } from "./data";
import { open, signIn } from "./shell";

test.afterAll(removeUsers);

test("a screen that broke says so; the bar still works, and loading again brings the screen back", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await page.route("**/api/v1/insights?*", (route) => route.fulfill({ json: { data: { period: "week" } } })); // not what the screen needs
  await open(page, "/insights");
  const broken = page.getByRole("alert").filter({ hasText: "Trang này vừa gặp lỗi" });
  await expect(broken).toBeVisible();
  await looksRight(page, "broken screen");

  await page.getByRole("navigation").getByRole("link", { name: "Hub" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Nhóm" })).toBeVisible();
  await expect(broken).toHaveCount(0);

  await open(page, "/insights");
  await expect(broken).toBeVisible();
  await page.unroute("**/api/v1/insights?*");
  await broken.getByRole("button", { name: "Tải lại trang" }).click();
  await expect(page.getByRole("region", { name: "Giờ học thật" })).toBeVisible();
});
