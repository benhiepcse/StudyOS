import { afterEach, expect, test, vi } from "vitest";
import { api, onSessionEnd, upload } from "@/shared/http/client";

const ended = () => Response.json({ error: { code: "UNAUTHENTICATED" } }, { status: 401 });
const ok = (data: unknown) => Response.json({ data });
let stop = () => {};
afterEach(() => { stop(); vi.unstubAllGlobals(); });

function server(...answers: (() => Response)[]) {
  const fetch = vi.fn(async (_path: string, _init: RequestInit) => answers.shift()!());
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

test("after signing in again the very same request is sent once more", async () => {
  const fetch = server(ended, () => ok("saved"));
  const ask = vi.fn(async () => true);
  stop = onSessionEnd(ask);
  await expect(api("PATCH", "/me", { displayName: "Ánh" }, { version: 3 })).resolves.toBe("saved");
  expect(ask).toHaveBeenCalledTimes(1);
  const [first, second] = fetch.mock.calls;
  expect(second).toEqual(first);
  expect((first![1].headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
});

test("a file is sent as it is, also again after signing in", async () => {
  const fetch = server(ended, () => ok("saved")), file = new Blob(["png"], { type: "image/png" });
  stop = onSessionEnd(async () => true);
  await expect(upload("/hubs/1/avatar", file, { version: 2, idempotencyKey: "k" })).resolves.toBe("saved");
  for (const [path, init] of fetch.mock.calls) {
    expect(path).toBe("/api/v1/hubs/1/avatar");
    expect(init).toMatchObject({ method: "PUT", headers: { "Content-Type": "image/png", "Idempotency-Key": "k", "If-Match": '"2"' } });
    expect(init.body).toBe(file);
  }
});

test("several requests at once ask only once", async () => {
  server(ended, ended, () => ok(1), () => ok(2));
  let signedIn = (_: boolean) => {};
  const ask = vi.fn(() => new Promise<boolean>((done) => { signedIn = done; }));
  stop = onSessionEnd(ask);
  const both = Promise.all([api("GET", "/a"), api("GET", "/b")]);
  await vi.waitFor(() => expect(ask).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done, 5));
  signedIn(true);
  await expect(both).resolves.toEqual([1, 2]);
  expect(ask).toHaveBeenCalledTimes(1);
});

test("closing the question, a second 401 and a page without the question all give the error", async () => {
  server(ended);
  stop = onSessionEnd(async () => false);
  await expect(api("GET", "/me")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  server(ended, ended);
  stop = onSessionEnd(async () => true);
  await expect(api("GET", "/me")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  stop();
  server(ended);
  await expect(api("GET", "/me")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
});

test("background work does not ask", async () => {
  server(ended);
  const ask = vi.fn(async () => true);
  stop = onSessionEnd(ask);
  await expect(api("GET", "/sync/state", undefined, { quiet: true })).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  expect(ask).not.toHaveBeenCalled();
});

test("a wrong password is an answer, not an ended session", async () => {
  server(() => Response.json({ error: { code: "INVALID_CREDENTIALS" } }, { status: 401 }));
  const ask = vi.fn(async () => true);
  stop = onSessionEnd(ask);
  await expect(api("POST", "/auth/sign-in", {})).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
  expect(ask).not.toHaveBeenCalled();
});
