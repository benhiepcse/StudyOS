import { randomUUID } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { admin, removeUsers } from "../integration/helpers";
import { open, signIn } from "./shell";

// Two browsers of one person, on the production build with the real Realtime. How the listener itself behaves is in tests/unit/sync.test.ts.
test.afterAll(removeUsers);

async function twoDevices(browser: Browser, baseURL: string) {
  const one = await browser.newContext({ baseURL }), two = await browser.newContext({ baseURL });
  await signIn(one, baseURL);
  await two.addCookies(await one.cookies());
  const pages = [await one.newPage(), await two.newPage()] as const;
  // The listener reads the state once its channel is open.
  await Promise.all(pages.map(async (page) => {
    const listening = page.waitForResponse("**/api/v1/sync/state");
    await open(page, "/settings");
    await listening;
  }));
  return { pages, close: () => Promise.all([one.close(), two.close()]) };
}
const nameBox = (page: Awaited<ReturnType<Browser["newPage"]>>) => page.getByRole("form", { name: "Hồ sơ" }).getByLabel("Tên hiển thị");

test("what one browser saves shows in the other within 3 seconds, but not over what is being typed there", async ({ browser, baseURL }) => {
  const { pages: [one, two], close } = await twoDevices(browser, baseURL!);
  await nameBox(one).fill("Tên từ máy một");
  await one.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(nameBox(two)).toHaveValue("Tên từ máy một", { timeout: 3000 });
  await expect(two.getByRole("button", { name: "Tài khoản của Tên từ máy một" })).toBeVisible();

  await nameBox(two).fill("Đang gõ dở");
  const reloaded = two.waitForResponse("**/api/v1/me");
  await nameBox(one).fill("Tên thứ hai");
  await one.getByRole("button", { name: "Lưu thay đổi" }).click();
  await reloaded;
  await two.waitForTimeout(300);
  await expect(nameBox(two)).toHaveValue("Đang gõ dở");
  await close();
});

test("when someone else has signed in to this browser, the page of the first person goes away", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, { metadata: { display_name: "Người Thứ Nhất" } });
  await open(page, "/settings");
  await context.clearCookies();
  const refused = page.waitForResponse((r) => r.url().endsWith("/sync/state") && r.status() === 401);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await refused; // the page has noticed the sign-out, and must still notice the next person
  await signIn(context, baseURL!, { email: `e2e-${randomUUID()}@example.test`, metadata: { display_name: "Người Thứ Hai" } });
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); // as coming back to the tab does
  await expect(page).toHaveURL("/today");
  await expect(page.getByRole("button", { name: "Tài khoản của Người Thứ Hai" })).toBeVisible();
});

test("a page of the first person can neither save nor load for the second, before the listener notices", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!, { metadata: { display_name: "Người Thứ Nhất" } });
  await page.route("**/api/v1/sync/state", (route) => route.abort()); // the listener knows nothing
  await open(page, "/settings");
  await context.clearCookies();
  const second = await signIn(context, baseURL!, { email: `e2e-${randomUUID()}@example.test`, metadata: { display_name: "Người Thứ Hai" } });
  const refused = page.waitForResponse((r) => r.url().endsWith("/me") && r.request().method() === "PATCH");
  await nameBox(page).fill("Ghi nhầm"); // unsaved, and still nothing asks whether to leave
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  expect((await refused).status()).toBe(409);
  await expect(page).toHaveURL("/today");
  await expect(page.getByRole("button", { name: "Tài khoản của Người Thứ Hai" })).toBeVisible();
  const [profile] = await admin`select display_name, version from app.profiles where id = ${second.id}`;
  expect(profile).toMatchObject({ display_name: "Người Thứ Hai" });
});

test("a session that has ended does not open the sign-in question by itself", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL!);
  await open(page, "/settings");
  await context.clearCookies();
  const refused = page.waitForResponse((r) => r.url().includes("/sync/") && r.status() === 401);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await refused;
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
