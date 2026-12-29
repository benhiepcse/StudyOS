import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as fileRoute from "@/app/api/v1/hub-files/[id]/route";
import * as linkRoute from "@/app/api/v1/hub-links/[id]/route";
import * as taskFilesRoute from "@/app/api/v1/hub-tasks/[id]/files/route";
import * as taskRoute from "@/app/api/v1/hub-tasks/[id]/route";
import * as uploadRoute from "@/app/api/v1/hub-uploads/[id]/route";
import * as activityRoute from "@/app/api/v1/hubs/[id]/activity/route";
import * as docsRoute from "@/app/api/v1/hubs/[id]/docs/route";
import * as filesRoute from "@/app/api/v1/hubs/[id]/files/route";
import * as linksRoute from "@/app/api/v1/hubs/[id]/links/route";
import * as tasksRoute from "@/app/api/v1/hubs/[id]/tasks/route";
import * as workRoute from "@/app/api/v1/hubs/[id]/work/route";
import * as hubsRoute from "@/app/api/v1/hubs/route";
import { EVERY_MINUTE } from "@/jobs";
import { MAX_FILE } from "@/modules/hub-tasks/files";
import { withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { peek } from "@/shared/storage";
import { caller, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
const { call, ok } = caller(actor, {
  "/hubs": hubsRoute, "/hubs/:id/docs": docsRoute, "/hubs/:id/links": linksRoute, "/hubs/:id/tasks": tasksRoute, "/hubs/:id/work": workRoute,
  "/hubs/:id/activity": activityRoute, "/hub-links/:id": linkRoute, "/hub-files/:id": fileRoute, "/hub-tasks/:id": taskRoute,
});

let [a, b, d]: string[] = [], hub = "", task = "";
beforeAll(async () => {
  [a, b, d] = await createProfiles(["An", "Bình", "Dũng"]);
});
afterAll(cleanup);
async function fresh() {
  hub = (await ok(a, "POST", "/hubs", { name: "Nhóm", color: "hub" })).id;
  await admin`insert into app.hub_members (hub_id, user_id) values (${hub}, ${b})`;
  task = (await ok(a, "POST", `/hubs/${hub}/tasks`, { title: "ERD" })).id;
}
const PDF = Buffer.from("%PDF-1.7\nnội dung");
const post = async (user: string, handler: RouteHandler, id: string, body: unknown, key: string = randomUUID()) => {
  const headers = new Headers({ "idempotency-key": key, "content-type": "application/json" });
  const response = await actor.run(user, () => handler(new Request("http://studyos.test/api/v1/x", { method: "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ id }) }));
  const { data, error } = await response.json();
  return { status: response.status, data, code: error?.code };
};
/** Đúng các bước của trình duyệt: xin địa chỉ, gửi vào kho, báo đã xong. */
async function send(user: string, to: { hub: string } | { task: string }, name: string, bytes: Buffer = PDF, key: string = randomUUID()) {
  const [id, handler]: [string, RouteHandler] = "hub" in to ? [to.hub, filesRoute.POST] : [to.task, taskFilesRoute.POST];
  const started = await post(user, handler, id, { name, size: bytes.length }, key);
  if (started.status !== 200) return started;
  const { object, url } = started.data;
  if (url) expect((await fetch(url, { method: "PUT", body: new Uint8Array(bytes) })).ok).toBe(true);
  return post(user, uploadRoute.POST, object, undefined, object);
}
const get = (user: string, id: string) => actor.run(user, () => fileRoute.GET(new Request("http://studyos.test/x"), { params: Promise.resolve({ id }) }));
/** Người tải được chuyển tới kho file. */
async function download(user: string, id: string) {
  const redirect = await get(user, id);
  expect(redirect.status).toBe(303);
  return fetch(redirect.headers.get("location")!);
}
const docs = (user = a) => ok(user, "GET", `/hubs/${hub}/docs`);

it("link chung và file của nhóm: ai trong nhóm cũng thấy, tải về đúng từng byte, và xóa được", async () => {
  await fresh();
  const link = await measured(b, false, () => ok(a, "POST", `/hubs/${hub}/links`, { url: "https://github.com/a/b", title: "Repo" }));
  const { status, data: file } = await measured(b, false, () => send(a, { hub }, "Báo cáo (1).pdf"));
  expect(status).toBe(200);
  expect(file).toEqual({ id: expect.any(String), name: "Báo cáo (1).pdf", size: PDF.length, uploadedBy: a, createdAt: expect.any(String), taskId: null, taskTitle: null });
  expect(await docs(b)).toEqual({ links: [link], files: [file], used: PDF.length });

  const response = await download(b, file.id);
  expect(Buffer.from(await response.arrayBuffer())).toEqual(PDF);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-disposition": expect.stringMatching(/^attachment;.*B%C3%A1o/),
  });
  await ok(b, "DELETE", `/hub-files/${file.id}`);
  await ok(b, "DELETE", `/hub-links/${link.id}`);
  expect(await docs()).toEqual({ links: [], files: [], used: 0 });
  expect((await get(a, file.id)).status).toBe(404);
  expect(await call(a, "DELETE", `/hub-files/${file.id}`)).toMatchObject(NOT_FOUND);
  const { items } = await ok(a, "GET", `/hubs/${hub}/activity`);
  expect(items.slice(0, 4).map((one: { action: string; resourceType: string; diff: object }) => [one.action, one.resourceType, one.diff])).toEqual([
    ["link_removed", "hub", { item: "Repo" }], ["file_removed", "hub", { item: "Báo cáo (1).pdf" }],
    ["file_added", "hub", { item: "Báo cáo (1).pdf" }], ["link_added", "hub", { item: "Repo" }]]);
});

it("file của task: hiện trong task, trên thẻ và trong mục của nhóm; task vào thùng rác thì không tải được nữa", async () => {
  await fresh();
  const { data: file } = await send(b, { task }, "sơ đồ.pdf");
  expect((await docs()).files).toEqual([{ ...file, taskId: task, taskTitle: "ERD" }]);
  const detail = await ok(a, "GET", `/hub-tasks/${task}`);
  expect(detail).toMatchObject({ files: [file], fileCount: 1, linkCount: 0, version: 1 });
  expect((await ok(a, "GET", `/hubs/${hub}/work`)).tasks[0]).toMatchObject({ fileCount: 1 });
  await ok(a, "DELETE", `/hub-tasks/${task}`, undefined, { version: 1 });
  expect(await docs()).toEqual({ links: [], files: [], used: PDF.length });
  expect((await get(a, file.id)).status).toBe(404);
  expect(await send(a, { task }, "x.pdf")).toMatchObject({ status: 404 });
  await admin`delete from app.hub_tasks where id = ${task}`;
  expect((await docs()).used).toBe(0);
});

it("người ngoài và người đã rời không thấy, không tải, không thêm, không xóa được gì", async () => {
  await fresh();
  const { data: file } = await send(a, { hub }, "a.pdf"), link = await ok(a, "POST", `/hubs/${hub}/links`, { url: "https://a.vn", title: "x" });
  await admin`update app.hub_members set status = 'left', left_at = now() where hub_id = ${hub} and user_id = ${b}`;
  for (const user of [b, d]) {
    expect((await get(user, file.id)).status).toBe(404);
    expect(await call(user, "GET", `/hubs/${hub}/docs`)).toMatchObject(NOT_FOUND);
    expect(await call(user, "POST", `/hubs/${hub}/links`, { url: "https://a.vn", title: "x" })).toMatchObject(NOT_FOUND);
    expect(await call(user, "DELETE", `/hub-files/${file.id}`)).toMatchObject(NOT_FOUND);
    expect(await call(user, "DELETE", `/hub-links/${link.id}`)).toMatchObject(NOT_FOUND);
    for (const to of [{ hub }, { task }]) expect((await send(user, to, "a.pdf")).status).toBe(404);
    expect(await withActor(user, (tx) => tx`select id from app.hub_files`)).toHaveLength(0);
  }
  expect((await docs()).files).toHaveLength(1);
  for (const write of ["update app.hub_files set name = 'x'", "delete from app.hub_files", `insert into app.hub_files (hub_id, name, object, size) values ('${hub}', 'x', gen_random_uuid(), 1)`]) {
    await expect(withActor(a, (tx) => tx.unsafe(write)), write).rejects.toMatchObject({ code: "42501" });
  }
});

it("chỉ nhận đúng loại, theo cả tên lẫn nội dung", async () => {
  await fresh();
  const zip = (inside: string) => Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.from(inside)]);
  const good: [string, Buffer][] = [["a.docx", zip("word/document.xml")], ["a.pptx", zip("ppt/x")], ["a.xlsx", zip("xl/x")], ["a.ZIP", zip("x")],
    ["a.png", Buffer.from("89504e470d0a1a0a00", "hex")], ["a.jpg", Buffer.from("ffd8ffe0", "hex")], ["a.doc", Buffer.from("d0cf11e0a1b11ae1", "hex")]];
  for (const [name, bytes] of good) expect((await send(a, { hub }, name, bytes)).status, name).toBe(200);
  const bad: [string, Buffer, string][] = [["a.exe", PDF, "FILE_TYPE"], ["a.html", PDF, "FILE_TYPE"], ["a.pdf", Buffer.from("MZ\0\0"), "FILE_INVALID"],
    ["a.docx", zip("evil"), "FILE_INVALID"], ["a.png", PDF, "FILE_INVALID"], ["a.pdf", Buffer.alloc(0), "FILE_INVALID"]];
  for (const [name, bytes, code] of bad) expect(await send(a, { hub }, name, bytes), String(name)).toMatchObject({ status: 422, code });
  expect((await docs()).files).toHaveLength(good.length);
});

it("đúng 25 MB thì được, hơn một byte thì không; hết 500 MB thì báo; gửi lại cùng khóa chỉ có một file", async () => {
  await fresh();
  const big = Buffer.alloc(MAX_FILE, 7);
  PDF.copy(big);
  const key = randomUUID(), first = await send(a, { hub }, "lớn.pdf", big, key);
  expect(first).toMatchObject({ status: 200, data: { size: MAX_FILE } });
  expect(await send(a, { hub }, "lớn.pdf", big, key)).toEqual(first);
  expect(Buffer.from(await (await download(b, first.data.id)).arrayBuffer()).equals(big)).toBe(true);
  expect(await send(a, { hub }, "x.pdf", Buffer.concat([big, Buffer.from("1")]))).toMatchObject({ status: 413, code: "FILE_TOO_LARGE" });
  await admin`insert into app.hub_files (hub_id, name, object, size) select ${hub}, 'x.pdf', gen_random_uuid(), ${MAX_FILE} from generate_series(1, 18)`;
  expect((await send(a, { hub }, "vừa.pdf", big.subarray(0, MAX_FILE - 1))).status).toBe(200);
  expect(await send(a, { hub }, "hết.pdf")).toMatchObject({ status: 409, code: "HUB_STORAGE_FULL" });
  await admin`delete from app.hub_files where hub_id = ${hub}`;
}, 120_000);

it("tối đa 50 link chung; link của task không tính vào đó", async () => {
  await fresh();
  await admin`insert into app.hub_task_links (hub_id, url, title) select ${hub}, 'https://a.vn', 'L' from generate_series(1, 49)`;
  await ok(a, "POST", `/hubs/${hub}/links`, { url: "https://a.vn", title: "50" });
  expect(await call(a, "POST", `/hubs/${hub}/links`, { url: "https://a.vn", title: "51" })).toMatchObject({ status: 409, error: { code: "LIST_LIMIT" } });
  expect((await call(a, "POST", `/hubs/${hub}/links`, { url: "javascript:alert(1)", title: "x" })).status).toBe(422);
});

it("gửi dở hoặc gửi khác với phiếu thì không thành file; file đã xóa được dọn khỏi kho", async () => {
  await fresh();
  const started = await post(a, filesRoute.POST, hub, { name: "a.pdf", size: PDF.length });
  const { object, url } = started.data;
  expect(await post(a, uploadRoute.POST, object, undefined, randomUUID())).toMatchObject({ status: 422, code: "FILE_INVALID" }); // chưa gửi gì
  await fetch(url, { method: "PUT", body: new Uint8Array(Buffer.concat([PDF, PDF])) });
  expect(await post(a, uploadRoute.POST, object, undefined, randomUUID())).toMatchObject({ status: 422, code: "FILE_INVALID" }); // dài hơn đã khai
  expect((await post(b, uploadRoute.POST, object, undefined, randomUUID())).status).toBe(404); // phiếu của người khác
  expect((await docs()).files).toHaveLength(0);

  const { data: file } = await send(a, { hub }, "b.pdf");
  const [{ stored }] = await admin`select object as stored from app.hub_files where id = ${file.id}`;
  await ok(a, "DELETE", `/hub-files/${file.id}`);
  await EVERY_MINUTE.purge_uploads();
  expect(await peek(stored)).toBeNull();
});
