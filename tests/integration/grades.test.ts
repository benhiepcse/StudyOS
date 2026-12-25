import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as bandsRoute from "@/app/api/v1/grades/bands/route";
import * as gradesRoute from "@/app/api/v1/grades/route";
import * as subjectGradesRoute from "@/app/api/v1/subjects/[id]/grades/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import { DEFAULT_BANDS } from "@/modules/grades/domain";
import { withActor } from "@/shared/db/client";
import { route } from "@/shared/http/route";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/grades": gradesRoute, "/grades/bands": bandsRoute, "/subjects": subjectsRoute, "/subjects/:id": subjectRoute,
  "/subjects/:id/grades": subjectGradesRoute,
});
const newUser = async () => (await createUser()).id;
let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

const newSubject = async (user = a, name = "Toán"): Promise<string> =>
  (await ok(user, "POST", "/subjects", { name, color: "grades", newSemester: { name: "HK1" } })).id;
const part = (name: string, weight: number, score: number | null = null, id?: string) => ({ ...(id && { id }), name, weight, score });
const THREE = [part("Trong lớp", 10, 9), part("Giữa kỳ", 40, 7), part("Cuối kỳ", 50)];
const put = (user: string, id: string, body: object, version: number) => call(user, "PUT", `/subjects/${id}/grades`, body, { version });
const save = (user: string, id: string, body: object, version: number) => ok(user, "PUT", `/subjects/${id}/grades`, body, { version });
const read = (user: string, id: string) => ok(user, "GET", `/subjects/${id}/grades`);

describe("điểm của một môn", () => {
  it("lưu cả bảng phần: thêm, sửa, đổi thứ tự, bỏ trong một lệnh; phần giữ mã của nó", async () => {
    const id = await newSubject();
    expect(await read(a, id)).toEqual({ subjectId: id, finalScore: null, parts: [], version: 1 });
    const first = await save(a, id, { mode: "parts", parts: THREE }, 1);
    expect(first).toEqual({
      subjectId: id, finalScore: null, version: 2, parts: THREE.map((one) => ({ ...one, id: expect.any(String) })),
    });
    const [lop, giua, cuoi] = first.parts;
    const parts = [{ ...cuoi, score: 8.25 }, { ...lop, name: " Chuyên cần ", weight: 9.99 }, part("Đồ án", 40.01, 0)];
    const second = await save(a, id, { mode: "parts", parts }, 2);
    expect(second.parts).toEqual([
      { ...cuoi, score: 8.25 }, { ...lop, name: "Chuyên cần", weight: 9.99 }, { ...part("Đồ án", 40.01, 0), id: expect.any(String) },
    ]);
    expect(await read(a, id)).toEqual(second);
    const [gone] = await admin`select deleted_at is not null as deleted, score::float8 from app.grade_parts where id = ${giua.id}`;
    expect(gone).toEqual({ deleted: true, score: 7 });
  });

  it("chưa đủ 100 % vẫn lưu được, thừa cũng vậy", async () => {
    const id = await newSubject();
    for (const [i, weights] of [[33.33, 33.33, 33.33], [80, 80]].entries()) {
      expect((await save(a, id, { mode: "parts", parts: weights.map((w) => part("x", w)) }, i + 1)).parts).toHaveLength(weights.length);
    }
  });

  it("đổi kiểu nhập phải nói rõ bỏ gì, nếu không thì không gì thay đổi", async () => {
    const id = await newSubject();
    await save(a, id, { mode: "final", finalScore: 8.55 }, 1);
    const toParts = { mode: "parts", parts: THREE };
    expect(await put(a, id, toParts, 2)).toMatchObject({ status: 409, error: { code: "GRADES_REPLACED", details: { drop: "final" } } });
    expect(await read(a, id)).toMatchObject({ finalScore: 8.55, parts: [], version: 2 });
    expect(await save(a, id, { ...toParts, drop: "final" }, 2)).toMatchObject({ finalScore: null, version: 3 });
    const toFinal = { mode: "final", finalScore: 9 };
    expect(await put(a, id, toFinal, 3)).toMatchObject({ status: 409, error: { code: "GRADES_REPLACED", details: { drop: "parts" } } });
    expect((await read(a, id)).parts).toHaveLength(3);
    expect(await save(a, id, { ...toFinal, drop: "parts" }, 3)).toEqual({ subjectId: id, finalScore: 9, parts: [], version: 4 });
    // Đã bỏ rồi thì không cần nói nữa.
    expect(await save(a, id, { mode: "final", finalScore: null }, 4)).toMatchObject({ finalScore: null });
    expect(await save(a, id, { mode: "parts", parts: [] }, 5)).toMatchObject({ parts: [], version: 6 });
  });

  it("phần của môn khác hoặc của người khác không chen vào được", async () => {
    const [id, other, theirs] = [await newSubject(), await newSubject(), await newSubject(b)];
    for (const [user, from] of [[a, other], [b, theirs]] as const) {
      const [stolen] = (await save(user, from, { mode: "parts", parts: [part("x", 100, 5)] }, 1)).parts;
      expect(await put(a, id, { mode: "parts", parts: [part("a", 50), part("b", 50, 1, stolen.id)] }, 1)).toMatchObject(invalidAt("parts.1.id"));
      expect((await read(user, from)).parts).toEqual([stolen]);
    }
  });

  it.each([
    [[part(" ", 10)], "parts.0.name"],
    [[part("x", 0)], "parts.0.weight"],
    [[part("x", 100.01)], "parts.0.weight"],
    [[part("x", 10), part("x", 33.333)], "parts.1.weight"],
    [[part("x", 10, 10.01)], "parts.0.score"],
    [[part("x", 10, -1)], "parts.0.score"],
    [[part("x", 10, 8.555)], "parts.0.score"],
    [Array(21).fill(part("x", 1)), "parts"],
  ])("từ chối %j → lỗi ở %s", async (parts, field) => {
    expect(await put(a, await newSubject(), { mode: "parts", parts }, 1)).toMatchObject(invalidAt(field));
  });

  it("một phần gửi hai lần, thiếu điểm cuối hoặc điểm cuối sai → 422", async () => {
    const id = await newSubject();
    const [one] = (await save(a, id, { mode: "parts", parts: [part("x", 50)] }, 1)).parts;
    expect(await put(a, id, { mode: "parts", parts: [one, one] }, 2)).toMatchObject(invalidAt("parts.1.id"));
    for (const finalScore of [undefined, 10.5, "9"]) {
      expect(await put(a, id, { mode: "final", finalScore, drop: "parts" }, 2)).toMatchObject(invalidAt("finalScore"));
    }
  });

  it("mọi trọng số và điểm hai chữ số đọc ra đúng như đã lưu", async () => {
    const id = await newSubject();
    let version = 1;
    for (let from = 0; from <= 1000; from += 20 * 7) {
      const parts = Array.from({ length: 20 }, (_, i) => Math.min(1000, from + i * 7)).map((n) => part("x", (n + 1) / 100, n / 100));
      const saved = await save(a, id, { mode: "parts", parts }, version++);
      expect(saved.parts.map(({ weight, score }: { weight: number; score: number }) => [weight, score])).toEqual(parts.map((one) => [one.weight, one.score]));
    }
  });
});

describe("GET /grades", () => {
  it("mọi môn kèm tổng kết, cả môn đã lưu trữ; môn chưa có điểm là null, không phải 0", async () => {
    const user = await newUser();
    const [none, final, open, missing, done] = [
      await newSubject(user, "Trống"), await newSubject(user, "Xong"), await newSubject(user, "Đang học"),
      await newSubject(user, "Thiếu"), await newSubject(user, "Đủ"),
    ];
    await save(user, final, { mode: "final", finalScore: 8 }, 1);
    await ok(user, "PATCH", `/subjects/${final}`, { archived: true }, { version: 2 });
    await save(user, open, { mode: "parts", parts: THREE }, 1);
    await save(user, missing, { mode: "parts", parts: [part("x", 60, 10)] }, 1);
    await save(user, done, { mode: "parts", parts: [part("x", 40, 8), part("y", 60, 9)] }, 1);
    const list = await ok(user, "GET", "/grades");
    expect(list[1]).toEqual({
      subjectId: final, semesterId: expect.any(String), name: "Xong", color: "grades", archivedAt: expect.any(String), mode: "final",
      result: { state: "final", score: 8, band: "B+" }, version: 3,
    });
    expect(list.map(({ subjectId, mode, result }: Record<string, unknown>) => [subjectId, mode, result])).toEqual([
      [none, null, null],
      [final, "final", { state: "final", score: 8, band: "B+" }],
      [open, "parts", { state: "open", needs: [{ band: "A", need: 9.6 }, { band: "B+", need: 8.6 }, { band: "B", need: 6.6 }] }],
      [missing, "parts", { state: "incomplete", missing: 40 }],
      [done, "parts", { state: "final", score: 8.6, band: "A" }],
    ]);
    await ok(user, "PUT", "/grades/bands", { bands: [{ label: "Đạt", min: 5 }] }, { version: 1 });
    expect((await ok(user, "GET", "/grades"))[4].result).toEqual({ state: "final", score: 8.6, band: "Đạt" });
  });
});

describe("mức chữ", () => {
  it("mặc định là bản 1; lưu thì xếp từ cao xuống; bản cũ bị từ chối", async () => {
    const user = await newUser();
    expect(await ok(user, "GET", "/grades/bands")).toEqual({ bands: DEFAULT_BANDS, version: 1 });
    const bands = [{ label: " C ", min: 5.5 }, { label: "A+", min: 9.25 }];
    const saved = await ok(user, "PUT", "/grades/bands", { bands }, { version: 1 });
    expect(saved).toEqual({ bands: [{ label: "A+", min: 9.25 }, { label: "C", min: 5.5 }], version: 2 });
    expect(await ok(user, "GET", "/grades/bands")).toEqual(saved);
    expect(await call(user, "PUT", "/grades/bands", { bands }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await ok(user, "PUT", "/grades/bands", { bands: DEFAULT_BANDS }, { version: 2 })).toEqual({ bands: DEFAULT_BANDS, version: 3 });
    expect(await ok(b, "GET", "/grades/bands")).toEqual({ bands: DEFAULT_BANDS, version: 1 });
  });

  it("chưa lưu lần nào mà gửi bản khác 1 → VERSION_CONFLICT; hai lần lưu đầu cùng lúc: một lần được", async () => {
    const user = await newUser();
    const send = (version: number) => call(user, "PUT", "/grades/bands", { bands: DEFAULT_BANDS }, { version });
    expect(await send(2)).toMatchObject(CONFLICT);
    expect((await Promise.all([send(1), send(1)])).map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it.each([
    [[], "bands"],
    [[{ label: "", min: 5 }], "bands.0.label"],
    [[{ label: "x".repeat(21), min: 5 }], "bands.0.label"],
    [[{ label: "A", min: 10.5 }], "bands.0.min"],
    [[{ label: "A", min: 9 }, { label: "A", min: 8 }], "bands.1.label"],
    [[{ label: "A", min: 9 }, { label: "B", min: 9 }], "bands.1.min"],
  ])("từ chối %j → lỗi ở %s", async (bands, field) => {
    expect(await call(a, "PUT", "/grades/bands", { bands }, { version: 1 })).toMatchObject(invalidAt(field));
  });
});

describe("quyền, phiên bản, đồng bộ, riêng tư", () => {
  it("bản cũ → VERSION_CONFLICT; của người khác giống hệt không có, 0 dòng bằng SQL", async () => {
    const id = await newSubject();
    await save(a, id, { mode: "parts", parts: THREE }, 1);
    expect(await put(a, id, { mode: "parts", parts: [] }, 1)).toMatchObject(CONFLICT);
    for (const [method, body] of [["GET"], ["PUT", { mode: "parts", parts: [] }]] as const) {
      const theirs = await call(b, method, `/subjects/${id}/grades`, body, { version: 2 });
      expect(theirs).toMatchObject(NOT_FOUND);
      expect(theirs).toEqual(await call(b, method, `/subjects/${randomUUID()}/grades`, body, { version: 2 }));
    }
    await withActor(b, async (tx) => {
      expect(await tx`select 1 from app.grade_parts where user_id = ${a}`).toHaveLength(0);
      expect((await tx`update app.grade_parts set score = 1 where subject_id = ${id}`).count).toBe(0);
    });
    await expect(withActor(b, (tx) => tx`
      insert into app.grade_parts (user_id, subject_id, name, weight, position) values (${b}, ${id}, 'x', 1, 0)`)).rejects.toMatchObject({ code: "23503" });
    await expect(withActor(a, (tx) => tx`delete from app.grade_parts`)).rejects.toMatchObject({ code: "42501" });
    expect((await read(a, id)).parts).toHaveLength(3);
  });

  it("điểm tăng sync_rev, không tăng plan_rev; lệnh hỏng và lệnh đọc không tăng", async () => {
    const user = await newUser();
    const id = await newSubject(user);
    await measured(user, false, () => save(user, id, { mode: "parts", parts: THREE }, 1));
    await measured(user, false, () => save(user, id, { mode: "final", finalScore: 9, drop: "parts" }, 2));
    await measured(user, false, () => ok(user, "PUT", "/grades/bands", { bands: DEFAULT_BANDS }, { version: 1 }));
    const before = await revisions(user);
    await put(user, id, { mode: "parts", parts: THREE }, 3);
    await put(user, id, { mode: "final", finalScore: 1 }, 2);
    await call(user, "PUT", "/grades/bands", { bands: DEFAULT_BANDS }, { version: 1 });
    for (const path of ["/grades", "/grades/bands", `/subjects/${id}/grades`]) await ok(user, "GET", path);
    expect(await revisions(user)).toEqual(before);
  });

  it("xóa môn thì các phần bị xóa mềm theo; môn lưu trữ vẫn đọc và sửa được", async () => {
    const user = await newUser();
    const id = await newSubject(user);
    await save(user, id, { mode: "parts", parts: THREE }, 1);
    await ok(user, "PATCH", `/subjects/${id}`, { archived: true }, { version: 2 });
    const { parts } = await read(user, id);
    expect((await save(user, id, { mode: "parts", parts: [{ ...parts[0], score: 10 }, parts[1], parts[2]] }, 3)).parts[0].score).toBe(10);
    await ok(user, "DELETE", `/subjects/${id}`, undefined, { version: 4 });
    expect(await call(user, "GET", `/subjects/${id}/grades`)).toMatchObject(NOT_FOUND);
    expect(await put(user, id, { mode: "parts", parts: [] }, 5)).toMatchObject(NOT_FOUND);
    expect(await ok(user, "GET", "/grades")).toEqual([]);
    const [row] = await admin`
      select count(*)::int as count, bool_and(p.deleted_at = s.deleted_at) as together
      from app.grade_parts p join app.subjects s on s.id = p.subject_id where s.id = ${id}`;
    expect(row).toEqual({ count: 3, together: true });
  });

  it("log không chứa điểm, kể cả khi database từ chối và nhắc lại cả dòng", async () => {
    const id = await newSubject();
    const logged = (["error", "warn", "log", "info"] as const).map((kind) => vi.spyOn(console, kind).mockImplementation(() => {}));
    await save(a, id, { mode: "parts", parts: [part("x", 100, 7.31)] }, 1);
    const broken = route({ write: true, run: ({ tx }) => tx`update app.grade_parts set score = 47.31 where subject_id = ${id}` });
    const request = new Request("http://studyos.test/api/v1/x", { method: "PUT", headers: { "idempotency-key": randomUUID() } });
    expect((await actor.run(a, () => broken(request, {}))).status).toBe(500);
    const text = logged.flatMap((spy) => spy.mock.calls.flat().map(String)).join("\n");
    vi.restoreAllMocks();
    expect(text).toContain("23514");
    expect(text).not.toContain("7.31");
  });
});
