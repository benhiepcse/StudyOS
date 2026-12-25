import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { removeUsers, createUser } from "../integration/helpers";

// The form has no page of its own until Settings (Task 7b), so it is tested in the playground, against the real server.
const PASSWORD = "mat-khau-dung-1", NEW = "mat-khau-moi-9";
test.afterAll(removeUsers);

const form = (page: Page) => page.getByRole("form", { name: "Đổi mật khẩu" });
const current = (page: Page) => form(page).getByLabel("Mật khẩu hiện tại", { exact: true });
const fresh = (page: Page) => form(page).getByLabel("Mật khẩu mới", { exact: true });
const save = (page: Page) => form(page).getByRole("button", { name: "Đổi mật khẩu" });
const signIn = (page: Page, email: string, password: string) => page.evaluate(async (body) =>
  (await fetch("/api/v1/auth/sign-in", { method: "POST", body: JSON.stringify(body) })).status, { email, password });

test.beforeEach(async ({ page }) => {
  await page.goto("/ui-playground");
  await expect(page.locator("defs filter").first()).toBeAttached();
});

test("changes the password of the signed-in person, after pointing at what is wrong", async ({ page }) => {
  test.slow(); // the development server compiles the routes on their first use
  const email = `e2e-${randomUUID()}@example.test`;
  await createUser({ email, password: PASSWORD });
  expect(await signIn(page, email, PASSWORD)).toBe(200);

  await save(page).click();
  await expect(current(page)).toHaveAccessibleDescription("Nhập mật khẩu hiện tại.");
  await expect(current(page)).toBeFocused();
  await expect(fresh(page)).toHaveAccessibleDescription("Nhập mật khẩu mới.");

  await current(page).fill("sai-mat-khau");
  await fresh(page).fill("ngan");
  await save(page).click();
  await expect(fresh(page)).toHaveAccessibleDescription("Dùng ít nhất 8 ký tự.");
  await expect(fresh(page)).toBeFocused();

  await fresh(page).fill(NEW);
  await save(page).click();
  await expect(current(page)).toHaveAccessibleDescription("Mật khẩu hiện tại không đúng.");
  await expect(current(page)).toBeFocused();

  await current(page).fill(PASSWORD);
  await fresh(page).fill(PASSWORD);
  await save(page).click();
  await expect(fresh(page)).toHaveAccessibleDescription("Mật khẩu mới phải khác mật khẩu hiện tại.");

  await fresh(page).fill(NEW);
  await save(page).click();
  await expect(form(page).getByRole("status")).toHaveText(/^Đã đổi mật khẩu\./);
  await expect(current(page)).toHaveValue("");
  await expect(fresh(page)).toHaveValue("");
  expect(await signIn(page, email, PASSWORD)).toBe(401);
  expect(await signIn(page, email, NEW)).toBe(200);
});

test("the answer gets lost after the password changed: it says so, and hides the passwords", async ({ page }) => {
  test.slow();
  const email = `e2e-${randomUUID()}@example.test`;
  await createUser({ email, password: PASSWORD });
  expect(await signIn(page, email, PASSWORD)).toBe(200);
  await page.route("**/api/v1/auth/change-password", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await current(page).fill(PASSWORD);
  await fresh(page).fill(NEW);
  await form(page).getByRole("button", { name: "Hiện mật khẩu mới" }).click();
  await save(page).click();
  await expect(form(page).getByRole("alert")).toHaveText(/có thể đã đổi rồi.*mật khẩu mới đã có hiệu lực/, { timeout: 15_000 });
  await expect(fresh(page)).toHaveAttribute("type", "password");
  expect(await signIn(page, email, NEW)).toBe(200);
});

test("signed out, it says to sign in again; one press sends one request", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/v1/auth/change-password", async (route) => {
    asked++;
    await new Promise((done) => setTimeout(done, 500));
    await route.continue();
  });
  await current(page).fill(PASSWORD);
  await fresh(page).fill(NEW);
  await save(page).dblclick();
  await expect(form(page).getByRole("alert")).toHaveText("Phiên đăng nhập đã hết. Hãy đăng nhập lại.", { timeout: 15_000 });
  expect(asked).toBe(1);
  await expect(fresh(page)).toHaveValue(NEW);
});

test("the eye of one field shows only that field, and axe finds nothing in the form", async ({ page }) => {
  await form(page).getByRole("button", { name: "Hiện mật khẩu hiện tại" }).click();
  await expect(current(page)).toHaveAttribute("type", "text");
  await expect(fresh(page)).toHaveAttribute("type", "password");
  const { violations } = await new AxeBuilder({ page }).include("form[aria-label='Đổi mật khẩu']").analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});
