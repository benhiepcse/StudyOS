import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as folderRoute from "@/app/api/v1/note-folders/[id]/route";
import * as foldersRoute from "@/app/api/v1/note-folders/route";
import * as restoreRoute from "@/app/api/v1/notes/[id]/restore/route";
import * as noteRoute from "@/app/api/v1/notes/[id]/route";
import * as notesRoute from "@/app/api/v1/notes/route";
import { EVERY_MINUTE } from "@/jobs";
import { bodyOf, type NoteDTO, type NoteRow } from "@/modules/notes/domain";
import { caller, CONFLICT, invalidAt, measured, NOT_FOUND } from "./caller";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/notes": notesRoute, "/notes/:id": noteRoute, "/notes/:id/restore": restoreRoute, "/note-folders": foldersRoute, "/note-folders/:id": folderRoute,
});
const newUser = async () => (await createUser()).id;
let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

const add = (user: string, text: string, folderId: string | null = null): Promise<NoteDTO> => ok(user, "POST", "/notes", { body: bodyOf(text), folderId });
const folder = (user: string, name = "Học") => ok(user, "POST", "/note-folders", { name });
const titles = async (user: string, query = "") => (await ok(user, "GET", `/notes${query}`)).items.map(({ title }: NoteRow) => title);

describe("ghi chú", () => {
  it("tạo, sửa, ghim, xóa, khôi phục; mỗi lệnh báo thiết bị khác một lần và không đổi lịch", async () => {
    const user = await newUser();
    const note = await measured(user, false, () => add(user, "Đại số\nchương 1"));
    expect(note).toEqual({
      id: expect.any(String), folderId: null, title: "Đại số", preview: "chương 1", pinned: false, version: 1, deletedAt: null,
      editedAt: expect.any(String), body: bodyOf("Đại số\nchương 1"),
    });
    const path = `/notes/${note.id}`;
    const pinned = await measured(user, false, () => ok(user, "PATCH", path, { pinned: true }, { version: 1 }));
    expect(pinned).toEqual({ ...note, pinned: true, version: 2 }); // ghim không đổi ngày sửa
    const edited = await measured(user, false, () => ok(user, "PATCH", path, { body: bodyOf("Hình học") }, { version: 2 }));
    expect(edited).toMatchObject({ title: "Hình học", preview: "", pinned: true, version: 3 });
    expect(edited.editedAt > note.editedAt).toBe(true);
    expect(await call(user, "PATCH", path, { body: bodyOf("cũ") }, { version: 2 })).toMatchObject(CONFLICT);
    expect(await measured(user, false, () => ok(user, "DELETE", path, undefined, { version: 3 }))).toBeNull();
    expect([await titles(user), await titles(user, "?folder=trash")]).toEqual([[], ["Hình học"]]);
    expect(await ok(user, "GET", path)).toMatchObject({ title: "Hình học", deletedAt: expect.any(String) });
    expect(await call(user, "PATCH", path, { pinned: true }, { version: 4 })).toMatchObject(NOT_FOUND);
    const back = await measured(user, false, () => ok(user, "POST", `${path}/restore`));
    expect(back).toMatchObject({ title: "Hình học", deletedAt: null, pinned: false, version: 5 });
    expect(await ok(user, "POST", `${path}/restore`)).toMatchObject({ version: 5 });
  });

  it("gửi lại cùng khóa chỉ tạo một ghi chú", async () => {
    const user = await newUser(), key = randomUUID(), body = { body: bodyOf("một") };
    const [first, again] = [await call(user, "POST", "/notes", body, { key }), await call(user, "POST", "/notes", body, { key })];
    expect(again.data).toEqual(first.data);
    expect(await titles(user)).toEqual(["một"]);
  });

  it("đã ghim trước, rồi sửa gần nhất; từng trang không thiếu không trùng", async () => {
    const user = await newUser();
    for (const name of ["1", "2", "3", "4", "5"]) await add(user, name);
    const { id } = (await ok(user, "GET", "/notes")).items.at(-1);
    await ok(user, "PATCH", `/notes/${id}`, { pinned: true }, { version: 1 });
    const seen: string[] = [];
    for (let after: string | null = ""; after !== null;) {
      const page = await ok(user, "GET", `/notes?limit=2${after && `&after=${after}`}`);
      seen.push(...page.items.map(({ title }: NoteRow) => title));
      after = page.after;
    }
    expect(seen).toEqual(["1", "5", "4", "3", "2"]);
  });

  it("tìm không dấu, mọi từ, cả trong nội dung; ký tự đặc biệt không phải mẫu", async () => {
    const user = await newUser();
    await add(user, "Đại số tuyến tính\nma trận 100%");
    await add(user, "Giải tích");
    expect(await titles(user, "?q=dai%20tran")).toEqual(["Đại số tuyến tính"]);
    expect(await titles(user, "?q=dai%20tich")).toEqual([]);
    expect(await titles(user, "?q=%25_")).toHaveLength(2); // chỉ có dấu: không lọc gì
  });

  it("nội dung sai hoặc quá dài, thư mục của người khác", async () => {
    expect(await call(a, "POST", "/notes", { body: { type: "doc", content: [{ type: "image" }] } })).toMatchObject(invalidAt("body"));
    expect(await call(a, "POST", "/notes", { body: bodyOf("ấ".repeat(80_000)) })).toMatchObject(invalidAt("body"));
    expect(await call(a, "POST", "/notes", { body: bodyOf("x\u0000") })).toMatchObject({ status: 422 });
    const { id } = await folder(b), note = await add(a, "x");
    expect(await call(a, "POST", "/notes", { body: bodyOf("x"), folderId: id })).toMatchObject(invalidAt("folderId"));
    expect(await call(a, "PATCH", `/notes/${note.id}`, { folderId: id }, { version: 1 })).toMatchObject(invalidAt("folderId"));
    expect((await call(a, "PATCH", `/notes/${note.id}`, {}, { version: 1 })).status).toBe(422);
  });
});

describe("thư mục", () => {
  it("đếm, đổi tên, và xóa thư mục thì giữ ghi chú", async () => {
    const user = await newUser(), { id } = await measured(user, false, () => folder(user));
    const [inside, gone] = [await add(user, "trong", id), await add(user, "đã xóa", id)];
    await add(user, "ngoài");
    await ok(user, "DELETE", `/notes/${gone.id}`, undefined, { version: 1 });
    expect(await titles(user, `?folder=${id}`)).toEqual(["trong"]);
    expect(await ok(user, "PATCH", `/note-folders/${id}`, { name: " Toán " }, { version: 1 })).toEqual({ id, name: "Toán", count: 1, version: 2 });
    expect(await ok(user, "GET", "/note-folders")).toEqual({ folders: [{ id, name: "Toán", count: 1, version: 2 }], all: 2, trash: 1 });
    expect(await call(user, "DELETE", `/note-folders/${id}`, undefined, { version: 1 })).toMatchObject(CONFLICT);
    await ok(user, "DELETE", `/note-folders/${id}`, undefined, { version: 2 });
    expect(await ok(user, "GET", "/note-folders")).toEqual({ folders: [], all: 2, trash: 1 });
    expect(await ok(user, "GET", `/notes/${inside.id}`)).toMatchObject({ folderId: null, version: 2 });
    expect(await ok(user, "POST", `/notes/${gone.id}/restore`)).toMatchObject({ folderId: null });
  });
});

it("tác vụ nền xóa hẳn ghi chú đã xóa quá 30 ngày, và chỉ những cái đó", async () => {
  const user = await newUser(), [old, recent, kept] = [await add(user, "cũ"), await add(user, "mới"), await add(user, "còn")];
  await admin`update app.notes set deleted_at = now() - interval '31 days' where id = ${old.id}`;
  await admin`update app.notes set deleted_at = now() - interval '29 days' where id = ${recent.id}`;
  expect(await titles(user, "?folder=trash")).toEqual(["mới"]);
  expect(await call(user, "GET", `/notes/${old.id}`)).toMatchObject(NOT_FOUND);
  expect(await call(user, "POST", `/notes/${old.id}/restore`)).toMatchObject(NOT_FOUND);
  await EVERY_MINUTE.purge_notes!();
  const left = await admin`select id from app.notes where user_id = ${user}`;
  expect(left.map(({ id }) => id).sort()).toEqual([recent.id, kept.id].sort());
});
