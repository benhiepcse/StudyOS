import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as semesterRoute from "@/app/api/v1/semesters/[id]/route";
import * as semestersRoute from "@/app/api/v1/semesters/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import * as topicRoute from "@/app/api/v1/topics/[id]/route";
import * as topicsRoute from "@/app/api/v1/topics/route";
import { SUBJECT_COLORS } from "@/modules/academic/schema";
import { createSubject, listSubjects } from "@/modules/academic/service";
import { type Tx, withActor } from "@/shared/db/client";
import type { existingSubject } from "@/shared/db/subject";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createUser } from "./helpers";

// Việc xác thực phiên đã có http.test.ts và auth.test.ts kiểm tra; ở đây chỉ cần biết ai đang gọi.
const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: Record<string, Partial<Record<string, RouteHandler>>> = {
  "/semesters": semestersRoute,
  "/semesters/:id": semesterRoute,
  "/subjects": subjectsRoute,
  "/subjects/:id": subjectRoute,
  "/topics": topicsRoute,
  "/topics/:id": topicRoute,
};

let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = (await Promise.all([createUser(), createUser()])).map((user) => user.id);
});
afterAll(cleanup);

type Options = { version?: number; key?: string };

/** Gọi route thật như `api()` của trình duyệt gọi. */
async function call(user: string, method: string, path: string, body?: unknown, { version, key }: Options = {}) {
  const url = new URL(`http://studyos.test/api/v1${path}`);
  const [, collection, id] = path.split("?")[0].split("/");
  const handler = ROUTES[`/${collection}${id ? "/:id" : ""}`][method]!;
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", key ?? randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await actor.run(user, () => handler(request, { params: id ? Promise.resolve({ id }) : undefined }));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}

async function ok(...args: Parameters<typeof call>) {
  const { status, data, error } = await call(...args);
  expect({ status, error }).toEqual({ status: 200, error: undefined });
  return data;
}

const newUser = async () => (await createUser()).id;
const newSemester = (user = a, name = "Học kỳ 1") => ok(user, "POST", "/semesters", { name });
const newSubject = async (user = a, fields: object = {}) =>
  ok(user, "POST", "/subjects", {
    semesterId: (await newSemester(user)).id,
    name: "Toán cao cấp",
    color: "courses",
    ...fields,
  });
const newTopic = async (user = a, subjectId?: string) =>
  ok(user, "POST", "/topics", { subjectId: subjectId ?? (await newSubject(user)).id, name: "Đạo hàm" });

const NOT_FOUND = { status: 404, error: { code: "NOT_FOUND" } };
const CONFLICT = { status: 409, error: { code: "VERSION_CONFLICT" } };
const invalidAt = (field: string, message: unknown = expect.any(String)) => ({
  status: 422,
  error: { code: "VALIDATION", details: { fields: { [field]: [message] } } },
});
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${user}`;
  return row;
};
/** Đồng hồ của database trong Docker có lúc lùi hơn một giây, nên test về thời gian tự đặt tuổi cho dòng. */
const makeOlder = (table: string, id: string) => admin`
  update ${admin(`app.${table}`)}
  set created_at = created_at - interval '1 hour', updated_at = updated_at - interval '1 hour' where id = ${id}`;
const countOf = async (user: string) => {
  const [row] = await admin`
    select (select count(*) from app.semesters where user_id = ${user})::int as semesters,
           (select count(*) from app.subjects where user_id = ${user})::int as subjects`;
  return row;
};

describe("tạo, đọc, sửa, xóa", () => {
  it("học kỳ", async () => {
    const user = await newUser();
    const first = await ok(user, "POST", "/semesters", { name: "  Học kỳ 1  " });
    expect(first).toEqual({ id: expect.any(String), name: "Học kỳ 1", version: 1 });
    const second = await newSemester(user, "Học kỳ 2");
    await makeOlder("semesters", first.id);
    expect(await ok(user, "GET", "/semesters")).toEqual([second, first]); // mới nhất trước
    const renamed = await ok(user, "PATCH", `/semesters/${first.id}`, { name: "HK1" }, { version: 1 });
    expect(renamed).toEqual({ ...first, name: "HK1", version: 2 });
    expect(await ok(user, "GET", `/semesters/${first.id}`)).toEqual(renamed);
    expect(await ok(user, "DELETE", `/semesters/${first.id}`, undefined, { version: 2 })).toBeNull();
    expect(await ok(user, "GET", "/semesters")).toEqual([second]);
    expect(await call(user, "GET", `/semesters/${first.id}`)).toMatchObject(NOT_FOUND);
  });

  it("môn học", async () => {
    const user = await newUser();
    const semester = await newSemester(user);
    const subject = await ok(user, "POST", "/subjects", { semesterId: semester.id, name: " Toán ", color: "exams", notes: " Phòng A1 " });
    expect(subject).toEqual({
      id: expect.any(String),
      semesterId: semester.id,
      name: "Toán",
      color: "exams",
      notes: "Phòng A1",
      archivedAt: null,
      version: 1,
    });
    const next = await newSemester(user, "Học kỳ 2");
    const path = `/subjects/${subject.id}`;
    const moved = await ok(user, "PATCH", path, { semesterId: next.id, name: "Lý", color: "ai" }, { version: 1 });
    expect(moved).toEqual({ ...subject, semesterId: next.id, name: "Lý", color: "ai", version: 2 });
    // Trường không gửi thì giữ nguyên; ghi chú gửi null hoặc rỗng thì xóa.
    expect(await ok(user, "PATCH", path, { notes: "  " }, { version: 2 })).toEqual({ ...moved, notes: null, version: 3 });
    expect(await ok(user, "GET", path)).toMatchObject({ name: "Lý", notes: null, version: 3 });
    expect(await ok(user, "DELETE", path, undefined, { version: 3 })).toBeNull();
    expect(await call(user, "GET", path)).toMatchObject(NOT_FOUND);
    expect(await ok(user, "GET", "/subjects?includeArchived=true")).toEqual([]);
  });

  it("chủ đề", async () => {
    const subject = await newSubject();
    const first = await ok(a, "POST", "/topics", { subjectId: subject.id, name: "Đạo hàm", notes: "Chương 2" });
    expect(first).toEqual({ id: expect.any(String), subjectId: subject.id, name: "Đạo hàm", notes: "Chương 2", version: 1,
      parentId: null, position: 0, durationMin: null, difficulty: "medium", priority: "medium", link: null, needs: [], task: null });
    const second = await newTopic(a, subject.id);
    await makeOlder("topics", first.id);
    await newTopic(a); // của môn khác
    expect(await ok(a, "GET", `/topics?subjectId=${subject.id}`)).toEqual([first, second]);
    const path = `/topics/${first.id}`;
    const edited = await ok(a, "PATCH", path, { name: "Tích phân", notes: null }, { version: 1 });
    expect(edited).toEqual({ ...first, name: "Tích phân", notes: null, version: 2 });
    expect(await ok(a, "GET", path)).toEqual(edited);
    expect(await ok(a, "DELETE", path, undefined, { version: 2 })).toBeNull();
    expect(await ok(a, "GET", `/topics?subjectId=${subject.id}`)).toEqual([second]);
  });

  it("hai môn cùng tên trong một học kỳ được phép", async () => {
    const { id: semesterId } = await newSemester();
    const [one, two] = [await newSubject(a, { semesterId }), await newSubject(a, { semesterId })];
    expect(one.name).toBe(two.name);
    expect(ids(await ok(a, "GET", "/subjects"))).toEqual(expect.arrayContaining([one.id, two.id]));
  });

  it("tên gõ bằng dấu rời được lưu thành dấu liền", async () => {
    expect((await newSubject(a, { name: "Toán".normalize("NFD") })).name).toBe("Toán".normalize("NFC"));
  });
});

describe("môn đầu tiên tạo luôn học kỳ", () => {
  const body = { newSemester: { name: "Học kỳ 1" }, name: "Toán", color: "courses" };

  it("một yêu cầu tạo cả hai", async () => {
    const user = await newUser();
    const subject = await ok(user, "POST", "/subjects", body);
    expect(await ok(user, "GET", "/semesters")).toEqual([{ id: subject.semesterId, name: "Học kỳ 1", version: 1 }]);
  });

  it("bấm hai lần cùng khóa → một học kỳ, một môn", async () => {
    const user = await newUser();
    const key = randomUUID();
    const save = () => ok(user, "POST", "/subjects", body, { key });
    const [first, second] = await Promise.all([save(), save()]);
    expect(second).toEqual(first);
    expect(await countOf(user)).toEqual({ semesters: 1, subjects: 1 });
  });

  it("hai yêu cầu đồng thời khác khóa dùng chung một học kỳ cùng tên", async () => {
    const user = await newUser();
    const saved = await Promise.all(Array.from({ length: 4 }, () => ok(user, "POST", "/subjects", body)));
    expect(new Set(saved.map((s) => s.semesterId)).size).toBe(1);
    expect(await countOf(user)).toEqual({ semesters: 1, subjects: 4 });
  });

  it("tạo môn thất bại thì không để lại học kỳ", async () => {
    const user = await newUser();
    const bad = { ...body, color: "#123456" as never }; // vượt qua zod để lỗi xảy ra ở câu INSERT môn
    await expect(withActor(user, (tx) => createSubject(tx, bad))).rejects.toMatchObject({ code: "23514" });
    expect(await countOf(user)).toEqual({ semesters: 0, subjects: 0 });
    expect(await revisions(user)).toEqual({ sync: 0, plan: 0 });
  });

  it("phải chọn đúng một: học kỳ có sẵn hoặc học kỳ mới", async () => {
    const { id: semesterId } = await newSemester();
    const { newSemester: _, ...neither } = body;
    expect(await call(a, "POST", "/subjects", neither)).toMatchObject(invalidAt("semesterId", "Chọn học kỳ."));
    expect(await call(a, "POST", "/subjects", { ...body, semesterId })).toMatchObject(invalidAt("semesterId", "Chọn học kỳ."));
    expect(await call(a, "POST", "/subjects", { ...body, newSemester: { name: " " } })).toMatchObject(
      invalidAt("newSemester.name", "Nhập tên học kỳ."),
    );
  });
});

describe("lưu trữ và xóa", () => {
  it("môn lưu trữ ẩn khỏi danh sách nhưng vẫn mở được và giữ liên kết", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const topic = await newTopic(user, subject.id);
    const path = `/subjects/${subject.id}`;
    const archived = await ok(user, "PATCH", path, { archived: true }, { version: 1 });
    expect(archived).toEqual({ ...subject, archivedAt: expect.stringMatching(/^\d{4}-.*Z$/), version: 2 });
    expect(await ok(user, "GET", "/subjects")).toEqual([]);
    expect(await ok(user, "GET", "/subjects?includeArchived=false")).toEqual([]);
    expect(await ok(user, "GET", "/subjects?includeArchived=true")).toEqual([archived]);
    expect(await ok(user, "GET", path)).toEqual(archived);
    expect(await ok(user, "GET", `/topics?subjectId=${subject.id}`)).toEqual([topic]);
    // Lưu trữ lại không đổi ngày lưu trữ.
    const again = await ok(user, "PATCH", path, { archived: true }, { version: 2 });
    expect(again.archivedAt).toBe(archived.archivedAt);
    await ok(user, "PATCH", path, { archived: false }, { version: 3 });
    expect(await withActor(user, (tx) => listSubjects(tx))).toEqual([{ ...subject, version: 4 }]);
  });

  it("không xóa được học kỳ còn môn, kể cả môn đã lưu trữ; hết môn thì xóa được", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const path = `/semesters/${subject.semesterId}`;
    const refused = {
      status: 409,
      error: { code: "SEMESTER_NOT_EMPTY", message: expect.stringContaining("Học kỳ này còn môn học") },
    };
    expect(await call(user, "DELETE", path, undefined, { version: 1 })).toMatchObject(refused);
    await ok(user, "PATCH", `/subjects/${subject.id}`, { archived: true }, { version: 1 });
    expect(await call(user, "DELETE", path, undefined, { version: 1 })).toMatchObject(refused);
    expect(await ok(user, "GET", path)).toMatchObject({ version: 1 });
    await ok(user, "DELETE", `/subjects/${subject.id}`, undefined, { version: 2 });
    await ok(user, "DELETE", path, undefined, { version: 1 });
  });

  it("xóa học kỳ và thêm môn vào đó cùng lúc không để lại môn mồ côi", async () => {
    const user = await newUser();
    for (let i = 0; i < 5; i++) {
      const { id } = await newSemester(user);
      const [removed, added] = await Promise.all([
        call(user, "DELETE", `/semesters/${id}`, undefined, { version: 1 }),
        call(user, "POST", "/subjects", { semesterId: id, name: "Toán", color: "ai" }),
      ]);
      expect([[200, 422], [409, 200]]).toContainEqual([removed.status, added.status]);
    }
  });

  it("xóa môn và thêm chủ đề vào đó cùng lúc không để lại chủ đề còn sống", async () => {
    const user = await newUser();
    for (let i = 0; i < 5; i++) {
      const { id } = await newSubject(user);
      const [removed, added] = await Promise.all([
        call(user, "DELETE", `/subjects/${id}`, undefined, { version: 1 }),
        call(user, "POST", "/topics", { subjectId: id, name: "Đạo hàm" }),
      ]);
      expect(removed.status).toBe(200);
      expect([200, 422]).toContain(added.status); // thêm trước thì bị xóa theo, thêm sau thì bị từ chối
      expect(await ok(user, "GET", `/topics?subjectId=${id}`)).toEqual([]);
    }
  });

  it("xóa môn thì chủ đề của nó cũng vào trạng thái đã xóa, dữ liệu vẫn còn trong database", async () => {
    const topic = await newTopic();
    await ok(a, "DELETE", `/subjects/${topic.subjectId}`, undefined, { version: 1 });
    expect(await call(a, "GET", `/topics/${topic.id}`)).toMatchObject(NOT_FOUND);
    expect(await ok(a, "GET", `/topics?subjectId=${topic.subjectId}`)).toEqual([]);
    const [row] = await admin`
      select s.deleted_at = t.deleted_at as together, t.version::int
      from app.topics t join app.subjects s on s.id = t.subject_id where t.id = ${topic.id}`;
    expect(row).toEqual({ together: true, version: 2 });
  });

  it("không thêm được vào học kỳ hay môn đã xóa", async () => {
    const semester = await newSemester();
    await ok(a, "DELETE", `/semesters/${semester.id}`, undefined, { version: 1 });
    expect(await call(a, "POST", "/subjects", { semesterId: semester.id, name: "x", color: "ai" })).toMatchObject(invalidAt("semesterId"));
    const subject = await newSubject();
    await ok(a, "DELETE", `/subjects/${subject.id}`, undefined, { version: 1 });
    expect(await call(a, "POST", "/topics", { subjectId: subject.id, name: "x" })).toMatchObject(invalidAt("subjectId"));
  });
});

describe("phiên bản và đồng bộ", () => {
  const created = {
    semesters: newSemester,
    subjects: newSubject,
    topics: newTopic,
  };

  it.each(["semesters", "subjects", "topics"] as const)(
    "%s: bản cũ → VERSION_CONFLICT; không có, đã xóa hoặc của người khác → NOT_FOUND",
    async (kind) => {
      const { id } = await created[kind](a);
      const path = `/${kind}/${id}`;
      await ok(a, "PATCH", path, { name: "Mới" }, { version: 1 });
      expect(await call(a, "PATCH", path, { name: "Đè" }, { version: 1 })).toMatchObject(CONFLICT);
      expect(await call(a, "DELETE", path, undefined, { version: 1 })).toMatchObject(CONFLICT);

      const missing = `/${kind}/${randomUUID()}`;
      for (const [method, body] of [["GET"], ["PATCH", { name: "Lấy" }], ["DELETE"]] as const) {
        for (const version of [1, 2]) {
          const theirs = await call(b, method, path, body, { version });
          expect(theirs).toMatchObject(NOT_FOUND);
          expect(theirs).toEqual(await call(b, method, missing, body, { version }));
        }
      }
      expect(await ok(a, "GET", path)).toMatchObject({ name: "Mới", version: 2 });

      await ok(a, "DELETE", path, undefined, { version: 2 });
      expect(await call(a, "PATCH", path, { name: "Đè" }, { version: 3 })).toMatchObject(NOT_FOUND);
      expect(await call(a, "DELETE", path, undefined, { version: 3 })).toMatchObject(NOT_FOUND);
    },
  );

  it("hai lần sửa đồng thời cùng phiên bản: đúng một lần thành công", async () => {
    const { id } = await newSubject();
    const results = await Promise.all(
      ["Một", "Hai"].map((name) => call(a, "PATCH", `/subjects/${id}`, { name }, { version: 1 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("mỗi lệnh ghi tăng sync_rev đúng một, không tăng plan_rev; lệnh hỏng và lệnh đọc không tăng gì", async () => {
    const user = await newUser();
    // Dòng cha tạo trước, để mỗi lần đo bên dưới chỉ có đúng một lệnh ghi.
    const parent = await newSubject(user);
    const creates = {
      semesters: { name: "Học kỳ 2" },
      subjects: { semesterId: parent.semesterId, name: "Lý", color: "ai" },
      topics: { subjectId: parent.id, name: "Đạo hàm" },
    };
    let { sync } = await revisions(user);
    const grew = async (command: string) =>
      expect({ command, ...(await revisions(user)) }).toEqual({ command, sync: ++sync, plan: 0 });
    for (const [kind, body] of Object.entries(creates)) {
      const { id } = await ok(user, "POST", `/${kind}`, body);
      await grew(`POST ${kind}`);
      await ok(user, "PATCH", `/${kind}/${id}`, { name: "Mới" }, { version: 1 });
      await grew(`PATCH ${kind}`);
      expect(await call(user, "PATCH", `/${kind}/${id}`, { name: "Đè" }, { version: 1 })).toMatchObject(CONFLICT);
      await ok(user, "GET", `/${kind}/${id}`);
      expect(await revisions(user)).toEqual({ sync, plan: 0 });
      await ok(user, "DELETE", `/${kind}/${id}`, undefined, { version: 2 });
      await grew(`DELETE ${kind}`);
    }
  });

  it("kiểu dữ liệu: hàm cần khóa không nhận transaction chưa qua beginWrite", () => {
    // Do `npm run typecheck` kiểm tra: dòng dưới hết lỗi kiểu thì chính chú thích này thành lỗi.
    // @ts-expect-error Tx thường thiếu dấu của WriteTx
    const locked: Parameters<typeof existingSubject>[0] = null as unknown as Tx;
    expect(locked).toBeNull();
  });

  it("updated_at đổi khi sửa", async () => {
    const { id } = await newSubject();
    await makeOlder("subjects", id);
    await ok(a, "PATCH", `/subjects/${id}`, { name: "Mới" }, { version: 1 });
    const [row] = await admin`select updated_at > created_at as later from app.subjects where id = ${id}`;
    expect(row.later).toBe(true);
  });
});

describe("kiểm tra đầu vào", () => {
  it.each([
    ["/semesters", {}, "name", "Nhập tên học kỳ."],
    ["/semesters", { name: "   " }, "name", "Nhập tên học kỳ."],
    ["/semesters", { name: "x".repeat(81) }, "name", "Tên học kỳ dài tối đa 80 ký tự."],
    ["/subjects", { name: null }, "name", "Nhập tên môn học."],
    ["/subjects", { name: "x".repeat(121) }, "name", "Tên môn học dài tối đa 120 ký tự."],
    ["/subjects", { notes: "x".repeat(5001) }, "notes", "Ghi chú dài tối đa 5000 ký tự."],
    ["/subjects", { color: "#3D8BFD" }, "color", "Chọn một màu trong bảng màu."],
    ["/subjects", { color: undefined }, "color", "Chọn một màu trong bảng màu."],
    ["/subjects", { semesterId: "abc" }, "semesterId", "Chọn học kỳ."],
    ["/topics", { subjectId: randomUUID() }, "name", "Nhập tên chủ đề."],
    ["/topics", { name: "x", subjectId: "abc" }, "subjectId", "Chọn môn học."],
  ])("POST %s %j → lỗi ở %s", async (path, fields, field, message) => {
    const valid = path === "/subjects" ? { semesterId: randomUUID(), name: "Toán", color: "ai" } : {};
    expect(await call(a, "POST", path, { ...valid, ...fields })).toMatchObject(invalidAt(field, message));
  });

  it("sửa cũng kiểm tra như tạo", async () => {
    const { id } = await newSubject();
    const edit = (body: object) => call(a, "PATCH", `/subjects/${id}`, body, { version: 1 });
    expect(await edit({ name: " " })).toMatchObject(invalidAt("name", "Nhập tên môn học."));
    expect(await edit({ color: "red" })).toMatchObject(invalidAt("color", "Chọn một màu trong bảng màu."));
    expect(await edit({ semesterId: randomUUID() })).toMatchObject(invalidAt("semesterId"));
  });

  it.each(["semesters", "subjects", "topics"] as const)("PATCH %s không có gì để sửa → 422, phiên bản giữ nguyên", async (kind) => {
    const { id } = await { semesters: newSemester, subjects: newSubject, topics: newTopic }[kind](a);
    const expected = kind === "semesters" ? invalidAt("name", "Nhập tên học kỳ.") : invalidAt("_", "Không có thay đổi nào để lưu.");
    expect(await call(a, "PATCH", `/${kind}/${id}`, {}, { version: 1 })).toMatchObject(expected);
    expect(await ok(a, "GET", `/${kind}/${id}`)).toMatchObject({ version: 1 });
  });

  it("trường lạ đi kèm trường hợp lệ bị từ chối, không bị bỏ qua âm thầm", async () => {
    const [semester, subject, topic] = [await newSemester(a), await newSubject(a), await newTopic(a)];
    const unknown = (key: string) => expect.stringContaining(`"${key}"`);
    for (const [path, row] of [["semesters", semester], ["subjects", subject], ["topics", topic]] as const) {
      const body = { name: "Mới", version: 9 };
      expect(await call(a, "PATCH", `/${path}/${row.id}`, body, { version: 1 })).toMatchObject(invalidAt("_", unknown("version")));
      expect(await ok(a, "GET", `/${path}/${row.id}`)).toEqual(row);
    }
    const added = { semesterId: semester.id, name: "Toán", color: "ai" };
    expect(await call(a, "POST", "/semesters", { name: "x", startDate: "2026-01-01" })).toMatchObject(invalidAt("_", unknown("startDate")));
    expect(await call(a, "POST", "/subjects", { ...added, archived: true })).toMatchObject(invalidAt("_", unknown("archived")));
    expect(await call(a, "POST", "/topics", { subjectId: subject.id, name: "x", color: "ai" })).toMatchObject(invalidAt("_", unknown("color")));
    expect(
      await call(a, "POST", "/subjects", { name: "Toán", color: "ai", newSemester: { name: "HK", id: 1 } }),
    ).toMatchObject(invalidAt("newSemester"));
    expect(await call(a, "GET", "/subjects?archived=true")).toMatchObject(invalidAt("_", unknown("archived")));
  });

  it("GET /topics cần môn học", async () => {
    expect(await call(a, "GET", "/topics")).toMatchObject(invalidAt("subjectId", "Chọn môn học."));
  });
});

describe("database tự bảo vệ", () => {
  const FOREIGN_KEY = { code: "23503" };
  const CHECK = { code: "23514" };
  const DENIED = { code: "42501" };

  it("môn của A gắn vào học kỳ của B bị từ chối, qua API và ngay trong database", async () => {
    const [mine, theirs] = [await newSubject(a), await newSemester(b)];
    const viaApi = await call(a, "POST", "/subjects", { semesterId: theirs.id, name: "x", color: "ai" });
    expect(viaApi).toMatchObject(invalidAt("semesterId"));
    expect(viaApi).toEqual(await call(a, "POST", "/subjects", { semesterId: randomUUID(), name: "x", color: "ai" }));
    await expect(withActor(a, (tx) => tx`
      insert into app.subjects (user_id, semester_id, name, color) values (${a}, ${theirs.id}, 'x', 'ai')`)).rejects.toMatchObject(FOREIGN_KEY);
    await expect(withActor(a, (tx) => tx`
      update app.subjects set semester_id = ${theirs.id} where id = ${mine.id}`)).rejects.toMatchObject(FOREIGN_KEY);
  });

  it("chủ đề của A gắn vào môn của B bị từ chối", async () => {
    const theirs = await newSubject(b);
    expect(await call(a, "POST", "/topics", { subjectId: theirs.id, name: "x" })).toMatchObject(invalidAt("subjectId"));
    await expect(withActor(a, (tx) => tx`
      insert into app.topics (user_id, subject_id, name) values (${a}, ${theirs.id}, 'x')`)).rejects.toMatchObject(FOREIGN_KEY);
    await newTopic(b, theirs.id);
    expect(await ok(a, "GET", `/topics?subjectId=${theirs.id}`)).toEqual([]);
  });

  it("RLS: không thấy, không sửa, không tạo hộ được dòng của người khác", async () => {
    const { id } = await newTopic(b);
    await withActor(a, async (tx) => {
      for (const table of ["semesters", "subjects", "topics"]) {
        expect(await tx`select 1 from ${tx(`app.${table}`)} where user_id <> ${a}`).toHaveLength(0);
        expect((await tx`update ${tx(`app.${table}`)} set name = 'x' where user_id = ${b}`).count).toBe(0);
      }
    });
    await expect(withActor(a, (tx) => tx`
      insert into app.semesters (user_id, name) values (${b}, 'x')`)).rejects.toMatchObject(DENIED);
    expect(await ok(b, "GET", `/topics/${id}`)).toMatchObject({ name: "Đạo hàm" });
  });

  it("app_runtime không xóa hẳn và không đổi chủ được", async () => {
    for (const table of ["semesters", "subjects", "topics"]) {
      await expect(withActor(a, (tx) => tx`delete from ${tx(`app.${table}`)}`)).rejects.toMatchObject(DENIED);
      await expect(withActor(a, (tx) => tx`update ${tx(`app.${table}`)} set user_id = ${b}`)).rejects.toMatchObject(DENIED);
    }
  });

  it("nhận đúng 12 màu", async () => {
    const { id } = await newSubject();
    expect(new Set(SUBJECT_COLORS).size).toBe(12);
    const paint = (color: string) => withActor(a, (tx) => tx`update app.subjects set color = ${color} where id = ${id}`);
    for (const color of SUBJECT_COLORS) expect((await paint(color)).count).toBe(1);
    for (const color of ["#3D8BFD", "Courses", "", "red"]) await expect(paint(color)).rejects.toMatchObject(CHECK);
  });

  it("từ chối tên rỗng, thừa khoảng trắng, quá dài và ghi chú quá dài", async () => {
    const topic = await newTopic();
    const subject = await ok(a, "GET", `/subjects/${topic.subjectId}`);
    const rows = [["semesters", subject.semesterId, 80], ["subjects", subject.id, 120], ["topics", topic.id, 120]] as const;
    for (const [table, id, max] of rows) {
      const set = (column: string, value: string) =>
        withActor(a, (tx) => tx`update ${tx(`app.${table}`)} set ${tx(column)} = ${value} where id = ${id}`);
      for (const name of ["", " ", " x", "x".repeat(max + 1)]) await expect(set("name", name)).rejects.toMatchObject(CHECK);
      expect((await set("name", "ế".repeat(max))).count).toBe(1);
      if (table !== "semesters") await expect(set("notes", "x".repeat(5001))).rejects.toMatchObject(CHECK);
    }
  });

  it("xóa tài khoản xóa hết dữ liệu môn học", async () => {
    const user = await newUser();
    await newTopic(user);
    await admin`delete from auth.users where id = ${user}`;
    expect(await countOf(user)).toEqual({ semesters: 0, subjects: 0 });
  });
});
