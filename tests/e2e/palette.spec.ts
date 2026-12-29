import { expect, test, type Page } from "@playwright/test";
import type { TaskDTO } from "../../src/modules/tasks/domain";
import { removeUsers } from "../integration/helpers";
import { call, looksRight, writes } from "./data";
import { open, signIn } from "./shell";

// Runs on the production build with the real API.
test.afterAll(removeUsers);
test.beforeEach(async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/today");
});
const panel = (page: Page) => page.getByRole("dialog", { name: "Tìm nhanh" });
const field = (page: Page) => panel(page).getByRole("combobox");
const option = (page: Page, name: string | RegExp) => panel(page).getByRole("option", { name });
const make = (page: Page, title: string) => call<TaskDTO>(page, "POST", "/tasks", { title });

test("Ctrl+K leads to a screen, a subject and a task by keyboard, without accents", async ({ page }) => {
  const { id } = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  const task = await make(page, "Nộp báo cáo đồ án");
  await page.reload();
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await expect(option(page, "Tổng quan")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);

  for (const [words, name, url] of [["mon hoc", "Môn học", "/subjects"], ["nhom", "Hub", "/hubs"], ["cai dat", "Cài đặt", "/settings"], ["toan", "Toán cao cấp", `/subjects/${id}`], ["bao cao do", "Nộp báo cáo đồ án", `/tasks/${task.id}`]] as const) {
    await page.keyboard.press("Control+k");
    await page.keyboard.type(words);
    await expect(option(page, name)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(url);
    await expect(panel(page)).toHaveCount(0);
  }
});

test("what is not there can be added, once, also after a lost answer; and Enter waits for the search", async ({ page }) => {
  const sent = writes(page);
  await page.getByRole("button", { name: "Tìm nhanh" }).click();
  await page.keyboard.type("Mua vở");
  await page.keyboard.press("Enter"); // nothing yet: the search has no answer
  await expect(option(page, "Thêm task “Mua vở”")).toHaveAttribute("aria-selected", "true");
  expect(sent).toEqual([]);
  await page.route("**/api/v1/tasks", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("alert")).toHaveText(/^Không kết nối được/);
  await option(page, /^Thêm/).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Đã thêm “Mua vở”");
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect((await call<{ items: unknown[] }>(page, "GET", "/tasks")).items).toHaveLength(1);
});

test("unsaved text is asked about, and another dialog keeps the keys", async ({ page }) => {
  const task = await make(page, "Viết luận");
  await open(page, `/tasks/${task.id}`);
  await page.getByLabel("Tên task").fill("Viết luận văn");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Control+k");
  await page.keyboard.type("ghi chu");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/tasks/${task.id}`);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Tên task")).toHaveValue("Viết luận văn");
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await page.keyboard.press("Control+k");
  await expect(panel(page)).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`it is readable on a phone and a desktop, ${colorScheme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await make(page, "Tổng hợp một báo cáo có cái tên dài đến mức không vừa một dòng trên điện thoại");
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      await open(page, "/today");
      await page.getByRole("button", { name: "Tìm nhanh" }).click();
      await field(page).fill("t");
      await expect(option(page, /^Tổng hợp/)).toBeVisible();
      await looksRight(page, `palette ${width}`, "[role=dialog]");
      await page.screenshot({ path: `docs/screenshots/palette/${width === 360 ? "phone" : "desktop"}-${colorScheme}.png` });
    }
  });
}
