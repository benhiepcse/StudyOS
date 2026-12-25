import { expect, test, type Browser, type Page } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { call, looksRight } from "./data";
import { open, signIn } from "./shell";

// Two people of one hub, on the production build with the real API and Realtime.
test.afterAll(removeUsers);

const bell = (page: Page) => page.getByRole("button", { name: /^Thông báo/ });
const panel = (page: Page) => page.getByRole("dialog", { name: "Thông báo" });

async function person(browser: Browser, baseURL: string, name: string) {
  const context = await browser.newContext({ baseURL });
  await signIn(context, baseURL, { metadata: { display_name: name } });
  const page = await context.newPage();
  const listening = page.waitForResponse("**/api/v1/sync/state"); // its channel is open from then on
  await open(page, "/settings");
  await listening;
  return page;
}
async function hubWithCode(page: Page, name: string) {
  const { id } = await call<{ id: string }>(page, "POST", "/hubs", { name, color: "courses" });
  const { code } = await call<{ code: string }>(page, "POST", `/hubs/${id}/invites`, {});
  return { id, code };
}

test("somebody joins: the bell counts it without a reload; opening it leads to the members and marks it read", async ({ browser, baseURL }) => {
  const [an, binh] = await Promise.all([person(browser, baseURL!, "An"), person(browser, baseURL!, "Bình")]);
  await expect(bell(an)).toHaveAccessibleName("Thông báo");
  await bell(an).click();
  await expect(panel(an)).toContainText("Chưa có thông báo nào");
  await an.keyboard.press("Escape");
  await expect(bell(an)).toBeFocused();

  const { id, code } = await hubWithCode(an, "Đồ án");
  await call(binh, "POST", "/hubs/join", { code });
  await expect(bell(an)).toHaveAccessibleName("Thông báo, 1 chưa đọc", { timeout: 5000 });
  await bell(an).click();
  await panel(an).getByRole("link", { name: /Chưa đọc: Bình đã vào nhóm “Đồ án”/ }).click();
  await expect(an).toHaveURL(`/hubs/${id}?tab=members`);
  await expect(panel(an)).toHaveCount(0);
  await expect(bell(an)).toHaveAccessibleName("Thông báo");
  await expect(bell(binh)).toHaveAccessibleName("Thông báo"); // who did it is not told about it
  await Promise.all([an.context().close(), binh.context().close()]);
});

test("all at once; and once out of the hub only its name is left, without a link", async ({ browser, baseURL }) => {
  const [an, binh] = await Promise.all([person(browser, baseURL!, "An"), person(browser, baseURL!, "Bình")]);
  for (const name of ["Nhóm một", "Nhóm hai"]) {
    const { id, code } = await hubWithCode(an, name);
    await call(binh, "POST", "/hubs/join", { code });
    if (name === "Nhóm hai") await call(an, "POST", `/hubs/${id}/leave`, {});
  }
  await open(an, "/today");
  await expect(bell(an)).toHaveAccessibleName("Thông báo, 2 chưa đọc");
  await bell(an).click();
  const gone = panel(an).getByRole("listitem").filter({ hasText: "Nhóm hai" });
  await expect(gone).toContainText("Một người đã vào nhóm");
  await expect(gone.getByRole("link")).toHaveCount(0);

  await an.route("**/api/v1/notifications/read", (route) => route.abort());
  const all = panel(an).getByRole("button", { name: "Đánh dấu đã đọc hết" });
  await all.click();
  await expect(panel(an).getByRole("alert")).toBeVisible();
  await expect(bell(an)).toHaveAccessibleName("Thông báo, 2 chưa đọc");
  await an.unroute("**/api/v1/notifications/read");
  await all.click();
  await expect(bell(an)).toHaveAccessibleName("Thông báo");
  await expect(panel(an).getByRole("alert")).toHaveCount(0);
  await expect(all).toHaveCount(0);
  await expect(panel(an).getByRole("list")).toBeFocused(); // the button that was pressed has gone
  await Promise.all([an.context().close(), binh.context().close()]);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`readable and accessible, ${colorScheme}`, async ({ page, context, browser, baseURL }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await signIn(context, baseURL!);
    await open(page, "/today");
    const { code } = await hubWithCode(page, "Đồ án tốt nghiệp ngành Công nghệ thông tin khóa 2024, nhóm số 7");
    const binh = await person(browser, baseURL!, "Trần Thị Bình");
    await call(binh, "POST", "/hubs/join", { code });
    for (const width of [360, 1440]) {
      await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
      await open(page, "/today");
      await bell(page).click();
      await expect(panel(page).getByRole("listitem")).toHaveCount(1);
      await expect(bell(page)).toHaveAccessibleName(/1 chưa đọc/); // so the header below is measured with its badge
      await page.screenshot({ path: `docs/screenshots/hubs/bell-${colorScheme}-${width}.png` });
      await looksRight(page, `bell ${colorScheme} ${width}`, "[role=dialog]");
      await page.keyboard.press("Escape");
      await looksRight(page, `header with a badge ${colorScheme} ${width}`);
    }
    await binh.context().close();
  });
}
