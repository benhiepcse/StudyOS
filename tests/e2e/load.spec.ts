import { randomUUID } from "node:crypto";
import { test } from "@playwright/test";
import { removeUsers } from "../integration/helpers";
import { call } from "./data";
import { hubOf, people } from "./people";

// Not a test: how the app holds with many people at once, with made-up people who are removed afterwards.
//   LOAD=10,50,100 npx playwright test e2e/load --project=chromium
// Each one opens a hub like a browser does (the page, and what it asks for), sometimes writes, and then reads for a second.
test.skip(!process.env.LOAD);
test.afterAll(removeUsers);

const SECONDS = Number(process.env.LOAD_SECONDS ?? 10);

test("many people at once", async ({ browser, baseURL }) => {
  test.setTimeout(600_000);
  const names = Array.from({ length: 12 }, (_, i) => `Người ${i + 1}`);
  const group = await people(browser, baseURL!, names), { id: hub } = await hubOf(group as never);
  const tasks: string[] = [];
  for (let i = 0; i < 40; i++) tasks.push((await call<{ id: string }>(group[0]!, "POST", `/hubs/${hub}/tasks`, { title: `Task ${i}`, assignees: [] })).id);
  const cookies = await Promise.all(group.map(async (one) => (await one!.context.cookies()).map(({ name, value }) => `${name}=${value}`).join("; ")));

  for (const n of process.env.LOAD!.split(",").map(Number)) {
    const times: Record<string, number[]> = { page: [], read: [], write: [] }, failed: Record<string, number> = {};
    const until = performance.now() + SECONDS * 1000;
    const hit = async (kind: string, who: number, path: string, init: RequestInit = {}) => {
      const from = performance.now();
      try {
        const response = await fetch(`${baseURL}${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(30_000), headers: { ...init.headers, cookie: cookies[who % cookies.length]! } });
        await response.arrayBuffer();
        if (response.status !== 200) failed[response.status] = (failed[response.status] ?? 0) + 1;
        else times[kind]!.push(performance.now() - from);
      } catch (error) {
        const why = (error as Error).name;
        failed[why] = (failed[why] ?? 0) + 1;
      }
    };
    await Promise.all(Array.from({ length: n }, async (_, who) => {
      await new Promise((done) => setTimeout(done, Math.random() * 1000));
      while (performance.now() < until) {
        await hit("page", who, `/hubs/${hub}`);
        await Promise.all(["", "/overview", "/work", "/members", "/votes", "/docs", "/busy-days"].map((part) => hit("read", who, `/api/v1/hubs/${hub}${part}`)));
        if (Math.random() < 0.2) await hit("write", who, `/api/v1/hub-tasks/${tasks[who % tasks.length]}/comments`, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": randomUUID() }, body: JSON.stringify({ body: "x" }) });
        await new Promise((done) => setTimeout(done, 1000));
      }
    }));
    const line = Object.entries(times).map(([kind, all]) => {
      all.sort((x, y) => x - y);
      const at = (p: number) => Math.round(all[Math.floor((all.length - 1) * p)] ?? 0);
      return `${kind} ${(all.length / SECONDS).toFixed(0)}/s p50 ${at(0.5)} p95 ${at(0.95)} max ${at(1)}`;
    });
    console.log(`${String(n).padStart(4)} | ${line.join(" | ")} | failed ${JSON.stringify(failed)}`);
  }
});
