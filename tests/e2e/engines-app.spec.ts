import { expect, test } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { contrastOnScreen, tooLow } from "./contrast";
import { BARS, call } from "./data";
import { people } from "./people";
import { open, signIn } from "./shell";

// The screens of the app in Firefox and WebKit, on the production build: they load without an error, fit, can be read and save.
// Playwright's WebKit on Windows is close to Safari but is not Safari on an iPhone.
const BASE = `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}`;
test.use({ baseURL: BASE });
test.afterAll(removeUsers);

test("every screen loads, fits and can be read, and quick add saves", async ({ page, context, browser, browserName }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()} ${error}`));
  await signIn(context, BASE);
  await open(page, "/settings");
  const subject = await call<{ id: string }>(page, "POST", "/subjects", { name: "Toán cao cấp", color: "courses", newSemester: { name: "Học kỳ 1" } });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format();
  const task = await call<{ id: string }>(page, "POST", "/tasks", { title: "Bài tập đạo hàm", subjectId: subject.id, due: { date: today } });
  await call(page, "POST", "/time-blocks", { taskId: task.id, start: { date: today, time: "10:00" }, end: { date: today, time: "11:00" } });
  const hub = await call<{ id: string }>(page, "POST", "/hubs", { name: "Đồ án Web", color: "hub" });
  const { code } = await call<{ code: string }>(page, "POST", `/hubs/${hub.id}/invites`, {});
  const [binh, chi] = await people(browser, BASE, ["Bình", "Chi"]);
  for (const one of [binh!, chi!]) await call(one, "POST", "/hubs/join", { code });
  await call(binh!, "POST", `/hubs/${hub.id}/votes`, { action: "remove_member", targetUserId: chi!.id });
  // The page refreshes itself after these changes. Firefox gives up a navigation that starts in the middle of that.
  await page.waitForTimeout(1500);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [[360, 780], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      for (const path of ["/dashboard", "/today", "/week", "/calendar?view=week", "/calendar?view=agenda", "/notes", "/tasks", `/tasks/${task.id}`, "/subjects", `/subjects/${subject.id}`, "/settings",
        "/hubs", ...["members", "votes", "activity"].map((tab) => `/hubs/${hub.id}?tab=${tab}`), `/join/${code}`]) {
        const where = `${path} ${width} ${colorScheme}`;
        await open(page, path);
        await expect(page.locator("html"), where).toHaveClass(/glass-frost-only/);
        await expect(page.locator("main [aria-busy=true]"), where).toHaveCount(0);
        await page.waitForTimeout(250);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBe(0);
        expect(tooLow(await contrastOnScreen(page, BARS), where)).toEqual([]);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${browserName}-${path.replace(task.id, "id").replace(subject.id, "id").replace(hub.id, "id").replace(code, "code").replace(/\W+/g, "-")}-${width}-${colorScheme}.png` });
      }
    }
  }
  await page.getByRole("button", { name: /^Thông báo, \d+ chưa đọc/ }).click();
  const bell = page.getByRole("dialog", { name: "Thông báo" });
  // Another server on the same database can send reminders about the task as well.
  await expect.poll(() => bell.getByRole("listitem").count()).toBeGreaterThanOrEqual(3);
  expect(tooLow(await contrastOnScreen(page, "[role=dialog]"), "bell")).toEqual([]);
  await bell.getByRole("link", { name: /Biểu quyết mới: đưa Chi/ }).click();
  await page.getByRole("button", { name: "Không đồng ý", exact: true }).click();
  await page.getByText(/^Xem các phiếu/).click(); // two voters: one "no" decides it, and it moves to the history
  await expect(page.getByText("Không đồng ý (1)")).toBeVisible();
  await open(page, "/tasks?status=inbox");
  await page.getByRole("button", { name: "Thêm nhanh" }).locator("visible=true").click();
  await page.getByLabel("Tên task", { exact: true }).fill("Mua vở");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-row]").filter({ hasText: "Mua vở" })).toBeVisible();
  expect(errors).toEqual([]);
});
