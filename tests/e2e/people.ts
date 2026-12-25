import type { Browser, BrowserContext, Page } from "@playwright/test";
import type { HubDTO, InviteDTO } from "../../src/modules/hubs/domain";
import { call } from "./data";
import { signIn } from "./shell";

/** Somebody with a session of their own. Without a page they act through the real API, which costs no browser memory. */
export interface Person extends Pick<Page, "request" | "url"> { id: string; name: string; context: BrowserContext }

export async function people(browser: Browser, baseURL: string, names: string[]): Promise<Person[]> {
  return Promise.all(names.map(async (name) => {
    const context = await browser.newContext({ baseURL });
    const { id } = await signIn(context, baseURL, { metadata: { display_name: name } });
    return { id, name, context, request: context.request, url: () => baseURL };
  }));
}

/** A hub made by the first of them that all the others have joined, in this order. */
export async function hubOf([first, ...others]: Person[], name = "Đồ án Web", more = {}): Promise<HubDTO & { code: string }> {
  const hub = await call<HubDTO>(first!, "POST", "/hubs", { name, color: "hub", ...more });
  const { code } = await call<InviteDTO>(first!, "POST", `/hubs/${hub.id}/invites`, {});
  for (const one of others) await call(one, "POST", "/hubs/join", { code });
  return { ...hub, code: code! };
}
