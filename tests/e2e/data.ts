import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Request } from "@playwright/test";
import { contrastOnPage, contrastOnScreen, tooLow } from "./contrast";
import { open } from "./shell";

/** Calls the real API as the signed-in person, such as from another device. A page has to be open; a Person need not have one. */
export async function call<T = Record<string, never>>(page: Pick<Page, "request" | "url">, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, data?: unknown, version?: number): Promise<T> {
  const response = await page.request.fetch(`/api/v1${path}`, {
    method, data,
    headers: { origin: new URL(page.url()).origin, "Idempotency-Key": randomUUID(), ...(version ? { "If-Match": `"${version}"` } : {}) },
  });
  const body = await response.json();
  expect(response.status(), JSON.stringify(body)).toBe(200);
  return body.data;
}

export interface Sent { method: string; path: string; body: unknown; key?: string; version?: string }
/** Every write that the page sends from now on. */
export function writes(page: Page): Sent[] {
  const sent: Sent[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "GET" || !r.url().includes("/api/v1/")) return;
    sent.push({ method: r.method(), path: new URL(r.url()).pathname.slice(7), body: r.postDataJSON(), key: r.headers()["idempotency-key"], version: r.headers()["if-match"] });
  });
  return sent;
}

export const BARS = ".top-bar, .tab-bar";
/** The checks that every screen has to pass at one size: no sideways scrolling, the limit of glass, contrast and axe. */
export async function looksRight(page: Page, where: string, scope = "body") {
  await page.waitForTimeout(250);
  const { over, glass } = await page.evaluate(() => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    glass: [...document.querySelectorAll(".glass:not([data-flat])")].filter((el) => el.checkVisibility()).length,
  }));
  expect(over, where).toBe(0);
  // Only at the height of a real screen: some checks make the page 2200 px high to measure a whole form at once.
  if (page.viewportSize()!.height <= 1000) expect(glass, where).toBeLessThanOrEqual(15);
  for (const amount of [0.5, 1, 2]) { // the clear end, the default and the tinted end
    await page.evaluate((value) => document.documentElement.style.setProperty("--glass-amount", String(value)), amount);
    if (scope !== "body") {
      expect(tooLow(await contrastOnPage(page, scope), `${where} at ${amount}`)).toEqual([]);
      continue;
    }
    expect(tooLow(await contrastOnScreen(page, BARS), `${where} at ${amount}`)).toEqual([]);
    // What lies half under a bar is about to be scrolled out from under it, so the page is measured without the bars.
    const bare = await page.addStyleTag({ content: `:is(${BARS}) { visibility: hidden }` });
    expect(tooLow(await contrastOnPage(page, "main"), `${where} at ${amount}`)).toEqual([]);
    await bare.evaluate((el) => (el as Element).remove());
  }
  await page.evaluate(() => document.documentElement.style.removeProperty("--glass-amount"));
  const { violations } = await new AxeBuilder({ page }).exclude("nextjs-portal").analyze();
  expect(violations.map((v) => `${where} ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
}

export async function everySize(page: Page, path: string, ready: () => Promise<unknown>) {
  for (const size of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width: size, height: size === 360 ? 780 : 900 });
    await open(page, path);
    await ready();
    await looksRight(page, `${path} ${size} px`);
  }
}
