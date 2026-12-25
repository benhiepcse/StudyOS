import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as calendarRoute from "@/app/api/v1/calendar/route";
import * as eventRoute from "@/app/api/v1/events/[id]/route";
import * as eventsRoute from "@/app/api/v1/events/route";
import * as examRoute from "@/app/api/v1/exams/[id]/route";
import * as examsRoute from "@/app/api/v1/exams/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import { withActor } from "@/shared/db/client";
import { caller, CONFLICT, failure, invalidAt, measured, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const { call, ok } = caller(actor, {
  "/calendar": calendarRoute, "/events": eventsRoute, "/events/:id": eventRoute, "/exams": examsRoute, "/exams/:id": examRoute,
  "/subjects": subjectsRoute, "/subjects/:id": subjectRoute,
});
const newUser = async () => (await createUser()).id;
let a: string;
let b: string;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

const at = (date: string, time: string) => ({ date, time });
const newSubject = (user = a) => ok(user, "POST", "/subjects", { name: "Toán", color: "exams", newSemester: { name: "HK1" } });
const exam = (subjectId: string, fields: object = {}) =>
  ({ subjectId, title: "Cuối kỳ", start: at("2030-01-09", "08:00"), durationMin: 90, ...fields });
const newExam = async (user = a, fields: object = {}) => ok(user, "POST", "/exams", exam((await newSubject(user)).id, fields));

describe("kỳ thi là sự kiện của lịch", () => {
  it("tạo, đọc, sửa, xóa; lịch và /events thấy đúng dòng đó", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const { warnings, ...saved } = await ok(user, "POST", "/exams", exam(subject.id, { location: " B1 ", notes: "" }));
    expect(warnings).toEqual([]);
    expect(saved).toEqual({
      id: expect.any(String), subjectId: subject.id, title: "Cuối kỳ", startAt: "2030-01-09T01:00:00.000Z",
      endAt: "2030-01-09T02:30:00.000Z", durationMin: 90, location: "B1", notes: null, version: 1,
    });
    expect(await ok(user, "GET", `/exams/${saved.id}`)).toEqual(saved);
    expect(await ok(user, "GET", `/events/${saved.id}`)).toMatchObject({ kind: "exam", locked: true, endAt: saved.endAt });
    const day = () => ok(user, "GET", "/calendar?from=2030-01-10&to=2030-01-10");
    expect(await day()).toEqual([]);
    const { warnings: _, ...moved } = await ok(user, "PATCH", `/exams/${saved.id}`, { start: at("2030-01-10", "13:00") }, { version: 1 });
    expect(moved).toEqual({ ...saved, startAt: "2030-01-10T06:00:00.000Z", endAt: "2030-01-10T07:30:00.000Z", version: 2 }); // giữ 90 phút
    expect(await day()).toMatchObject([{ source: "event", sourceId: saved.id, kind: "exam", locked: true }]);
    expect(await ok(user, "PATCH", `/exams/${saved.id}`, { durationMin: 60, title: "Giữa kỳ", location: null }, { version: 2 }))
      .toMatchObject({ title: "Giữa kỳ", location: null, startAt: moved.startAt, endAt: "2030-01-10T07:00:00.000Z", durationMin: 60, version: 3 });
    expect(await ok(user, "DELETE", `/exams/${saved.id}`, undefined, { version: 3 })).toBeNull();
    expect([await ok(user, "GET", "/exams"), await day()]).toEqual([[], []]);
    expect(await call(user, "GET", `/events/${saved.id}`)).toMatchObject(NOT_FOUND);
  });

  it("danh sách xếp theo ngày, có cả kỳ thi tạo từ lịch, không có sự kiện khác", async () => {
    const user = await newUser();
    const late = await newExam(user, { start: at("2030-03-01", "08:00") });
    const past = await newExam(user, { start: at("2020-03-01", "08:00") });
    const event = (kind: string) =>
      ok(user, "POST", "/events", { title: "Từ lịch", kind, start: at("2030-02-01", "08:00"), end: at("2030-02-01", "10:00") });
    const [mine] = [await event("exam"), await event("meeting")];
    const list = await ok(user, "GET", "/exams");
    expect(list.map(({ id }: { id: string }) => id)).toEqual([past.id, mine.id, late.id]);
    expect(list[1]).toMatchObject({ subjectId: null, durationMin: 120 });
  });

  it("sửa và xóa qua /events thì kỳ thi đổi theo; đổi sang loại khác thì thôi là kỳ thi", async () => {
    const user = await newUser();
    const { id } = await newExam(user);
    const patch = (body: object, version: number) => ok(user, "PATCH", `/events/${id}`, body, { version });
    await patch({ title: "Thi lại", location: "C2" }, 1);
    expect(await ok(user, "GET", `/exams/${id}`)).toMatchObject({ title: "Thi lại", location: "C2", version: 2 });
    expect(await patch({ kind: "meeting", locked: false }, 2)).toMatchObject({ kind: "meeting", locked: false });
    for (const method of ["GET", "PATCH", "DELETE"]) {
      expect(await call(user, method, `/exams/${id}`, method === "PATCH" ? { title: "x" } : undefined, { version: 3 })).toMatchObject(NOT_FOUND);
    }
    expect(await ok(user, "GET", "/exams")).toEqual([]);
    expect(await patch({ kind: "exam" }, 3)).toMatchObject({ locked: true });
    await ok(user, "DELETE", `/events/${id}`, undefined, { version: 4 });
    expect(await call(user, "GET", `/exams/${id}`)).toMatchObject(NOT_FOUND);
  });

  it("luôn khóa: /events không mở khóa và không dời được, và nói sửa ở đâu", async () => {
    const user = await newUser();
    const { id } = await newExam(user);
    const patch = (body: object) => call(user, "PATCH", `/events/${id}`, body, { version: 1 });
    const dragged = await patch({ start: at("2030-01-11", "08:00"), end: at("2030-01-11", "09:30") });
    expect(dragged).toMatchObject(failure(409, "EXAM_LOCKED"));
    expect(dragged.error.message).toContain("Lịch thi");
    expect(await patch({ locked: false })).toMatchObject(invalidAt("locked", expect.stringContaining("Lịch thi")));
    expect(await call(user, "POST", "/events", {
      title: "Thi", kind: "exam", locked: false, start: at("2030-01-11", "08:00"), end: at("2030-01-11", "09:00"),
    })).toMatchObject(invalidAt("locked"));
    // Dòng cũ từng được mở khóa: đọc ra vẫn là khóa.
    await admin`update app.calendar_events set locked = false where id = ${id}`;
    expect(await ok(user, "GET", `/events/${id}`)).toMatchObject({ locked: true });
    expect(await patch({ start: at("2030-01-11", "08:00"), end: at("2030-01-11", "09:30") })).toMatchObject(failure(409, "EXAM_LOCKED"));
  });

  it("trùng lịch chỉ là cảnh báo", async () => {
    const user = await newUser();
    const first = await newExam(user);
    expect((await newExam(user)).warnings).toMatchObject([{ type: "event", id: first.id }]);
  });

  it("xóa môn: kỳ thi còn, thôi thuộc môn, vẫn sửa được; lưu trữ môn thì không đổi gì", async () => {
    const user = await newUser();
    const { id, subjectId } = await newExam(user);
    await ok(user, "PATCH", `/subjects/${subjectId}`, { archived: true }, { version: 1 });
    expect(await ok(user, "GET", `/exams/${id}`)).toMatchObject({ subjectId, version: 1 });
    await ok(user, "DELETE", `/subjects/${subjectId}`, undefined, { version: 2 });
    expect(await ok(user, "GET", `/exams/${id}`)).toMatchObject({ subjectId: null, version: 2 });
    expect(await ok(user, "PATCH", `/exams/${id}`, { location: "D1" }, { version: 2 })).toMatchObject({ subjectId: null, location: "D1" });
  });
});

describe("quyền, phiên bản, đồng bộ", () => {
  it("bản cũ → VERSION_CONFLICT; của người khác giống hệt không có", async () => {
    const { id } = await newExam();
    await ok(a, "PATCH", `/exams/${id}`, { title: "Mới" }, { version: 1 });
    expect(await call(a, "PATCH", `/exams/${id}`, { title: "Đè" }, { version: 1 })).toMatchObject(CONFLICT);
    expect(await call(a, "DELETE", `/exams/${id}`, undefined, { version: 1 })).toMatchObject(CONFLICT);
    for (const [method, body] of [["GET"], ["PATCH", { title: "Lấy" }], ["DELETE"]] as const) {
      const theirs = await call(b, method, `/exams/${id}`, body, { version: 2 });
      expect(theirs).toMatchObject(NOT_FOUND);
      expect(theirs).toEqual(await call(b, method, `/exams/${randomUUID()}`, body, { version: 2 }));
    }
    expect(await withActor(b, (tx) => tx`select 1 from app.calendar_events where id = ${id}`)).toHaveLength(0);
  });

  it("không gắn được vào môn của người khác hay môn đã xóa", async () => {
    const [theirs, gone, mine] = [await newSubject(b), await newSubject(), await newExam()];
    await ok(a, "DELETE", `/subjects/${gone.id}`, undefined, { version: 1 });
    for (const { id } of [theirs, gone]) {
      expect(await call(a, "POST", "/exams", exam(id))).toMatchObject(invalidAt("subjectId"));
      expect(await call(a, "PATCH", `/exams/${mine.id}`, { subjectId: id }, { version: 1 })).toMatchObject(invalidAt("subjectId"));
    }
  });

  it("mỗi lệnh ghi tăng sync_rev và plan_rev một; lệnh hỏng và lệnh đọc không tăng", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const { id } = await measured(user, true, () => ok(user, "POST", "/exams", exam(subject.id)));
    await measured(user, true, () => ok(user, "PATCH", `/exams/${id}`, { durationMin: 60 }, { version: 1 }));
    const before = await revisions(user);
    await call(user, "PATCH", `/exams/${id}`, { durationMin: 90 }, { version: 1 });
    await call(user, "DELETE", `/exams/${id}`, undefined, { version: 1 });
    await ok(user, "GET", "/exams");
    expect(await revisions(user)).toEqual(before);
    await measured(user, true, () => ok(user, "DELETE", `/exams/${id}`, undefined, { version: 2 }));
  });

  it.each([
    [{ subjectId: undefined }, "subjectId", "Chọn môn học."],
    [{ title: " " }, "title", "Nhập tên."],
    [{ start: undefined }, "start", "Chọn ngày và giờ."],
    [{ durationMin: 0 }, "durationMin", expect.any(String)],
    [{ durationMin: 1441 }, "durationMin", expect.any(String)],
    [{ start: at("2099-12-31", "23:00"), durationMin: 1440 }, "durationMin", expect.any(String)],
    [{ locked: false }, "_", expect.stringContaining('"locked"')],
  ])("POST %j → lỗi ở %s", async (fields, field, message) => {
    await admin`update app.profiles set timezone = 'Pacific/Pago_Pago' where id = ${b}`;
    expect(await call(b, "POST", "/exams", exam((await newSubject(b)).id, fields))).toMatchObject(invalidAt(field, message));
  });

  it("PATCH rỗng → 422", async () => {
    const { id } = await newExam();
    expect(await call(a, "PATCH", `/exams/${id}`, {}, { version: 1 })).toMatchObject(invalidAt("_", "Không có thay đổi nào để lưu."));
  });
});
