import type { BrowserContext, Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { createUser, sessionCookies } from "../integration/helpers";

export const PERSON = "Nguyễn Thị Ánh";

/** Signs a new person in, with the cookies of a real session. The spec has to call `removeUsers` at the end. */
export async function signIn(context: BrowserContext, baseURL: string, options: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser({ metadata: { display_name: PERSON }, ...options });
  const jar = await sessionCookies(user);
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: baseURL })));
  return user;
}

/** Waits until React has taken over the page. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("html.glass-frost-only, defs filter").first()).toBeAttached();
}
