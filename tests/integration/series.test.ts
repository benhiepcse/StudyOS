import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as seriesOneRoute from "@/app/api/v1/event-series/[id]/route";
import * as seriesRoute from "@/app/api/v1/event-series/route";
import * as eventRoute from "@/app/api/v1/events/[id]/route";
import * as eventsRoute from "@/app/api/v1/events/route";
import * as subjectRoute from "@/app/api/v1/subjects/[id]/route";
import * as subjectsRoute from "@/app/api/v1/subjects/route";
import * as tasksRoute from "@/app/api/v1/tasks/route";
import * as blockRoute from "@/app/api/v1/time-blocks/[id]/route";
import * as blocksRoute from "@/app/api/v1/time-blocks/route";
import type { SavedEventDTO } from "@/modules/calendar/event-service";
import { type OccurrenceDTO, occurrencesBetween, queryRange } from "@/modules/calendar/fixed";
import type { Series } from "@/modules/calendar/series";
import { type Tx, withActor } from "@/shared/db/client";
import type { RouteHandler } from "@/shared/http/route";
import { admin, cleanup, createUser } from "./helpers";

// Sự kiện đơn và lịch lặp: /events, /event-series, cảnh báo trùng lịch, và OVERLAP của phiên làm việc.

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));

const ROUTES: [RegExp, Partial<Record<string, RouteHandler>>][] = [
  [/^\/events$/, eventsRoute],
  [/^\/events\/(?<id>[^/]+)$/, eventRoute],
  [/^\/event-series$/, seriesRoute],
  [/^\/event-series\/(?<id>[^/]+)$/, seriesOneRoute],
  [/^\/subjects$/, subjectsRoute],
  [/^\/subjects\/(?<id>[^/]+)$/, subjectRoute],
  [/^\/tasks$/, tasksRoute],
  [/^\/time-blocks$/, blocksRoute],
  [/^\/time-blocks\/(?<id>[^/]+)$/, blockRoute],
];

let a: string;
let b: string;
const newUser = async () => (await createUser()).id;
beforeAll(async () => {
  [a, b] = await Promise.all([newUser(), newUser()]);
});
afterAll(cleanup);

/** Gọi route thật như `api()` của trình duyệt gọi. */
async function call(
  user: string, method: string, path: string, body?: unknown, { version, key }: { version?: number; key?: string } = {},
) {
  const url = new URL(`http://studyos.test/api/v1${path}`);
  const pathname = path.split("?")[0];
  const [pattern, handlers] = ROUTES.find(([regex]) => regex.test(pathname))!;
  const params = { ...pattern.exec(pathname)!.groups };
  const headers = new Headers();
  if (method !== "GET") headers.set("idempotency-key", key ?? randomUUID());
  if (version !== undefined) headers.set("if-match", `"${version}"`);
  const request = new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const response = await actor.run(user, () => handlers[method]!(request, { params: Promise.resolve(params) }));
  const { data, error } = await response.json();
  return { status: response.status, data, error };
}

async function ok(...args: Parameters<typeof call>) {
  const { status, data, error } = await call(...args);
  expect({ status, error }).toEqual({ status: 200, error: undefined });
  return data;
}

const at = (text: string) => ({ date: text.slice(0, 10), time: text.slice(11) });
const span = (start: string, end: string) => ({ start: at(start), end: at(end) });
/** Thứ Tư 09/01/2030, giờ Việt Nam. */
const on9 = (start: string, end: string) => span(`2030-01-09 ${start}`, `2030-01-09 ${end}`);

const newSubject = (user: string) =>
  ok(user, "POST", "/subjects", { name: "Toán", color: "courses", newSemester: { name: "HK1" } });
const newEvent = (user: string, fields: object = {}): Promise<SavedEventDTO> =>
  ok(user, "POST", "/events", { title: "Họp", kind: "meeting", ...on9("10:00", "11:00"), ...fields });
const patchEvent = (user: string, event: { id: string; version: number }, body: object) =>
  call(user, "PATCH", `/events/${event.id}`, body, { version: event.version });
const newBlock = async (user: string, time: object, due?: object) => {
  const task = await ok(user, "POST", "/tasks", { title: "Bài tập", due });
  return ok(user, "POST", "/time-blocks", { taskId: task.id, ...time });
};

/** Thứ Tư 07:00–09:00, từ thứ Ba 01/01/2030 đến 28/02/2030: 02, 09, 16, 23, 30/01, 06, 13, 20, 27/02. */
const session = (fields: object = {}) => ({
  weekday: 3, localStart: "07:00", localEnd: "09:00", startDate: "2030-01-01", endDate: "2030-02-28", intervalWeeks: 1,
  location: "A1", ...fields,
});
const WEDNESDAYS = ["2030-01-02", "2030-01-09", "2030-01-16", "2030-01-23", "2030-01-30", "2030-02-06", "2030-02-13", "2030-02-20", "2030-02-27"];
const EVERY_OTHER = WEDNESDAYS.filter((_, i) => i % 2 === 0);
const timetable = (sessions: object[] = [session()], fields: object = {}) => ({ title: "Toán", kind: "class", sessions, ...fields });
const newSeries = async (user: string, fields: object = {}): Promise<Series> =>
  (await ok(user, "POST", "/event-series", timetable([session(fields)]))).series[0];
const edit = (user: string, id: string, version: number, body: object) =>
  call(user, "PATCH", `/event-series/${id}`, body, { version });
const remove = (user: string, id: string, version: number, body: object) =>
  call(user, "DELETE", `/event-series/${id}`, body, { version });
const listSeries = (user: string): Promise<Series[]> => ok(user, "GET", "/event-series");
const getSeries = async (user: string, id: string): Promise<Series> => {
  const { exceptions: _, ...series } = await ok(user, "GET", `/event-series/${id}`);
  return series;
};

const sessions = (user: string, from = "2030-01-01", to = "2030-03-31"): Promise<OccurrenceDTO[]> =>
  withActor(user, async (tx) => occurrencesBetween(tx, await queryRange(tx, { from, to })));
/** "2030-01-09 07:00" theo giờ Việt Nam của từng buổi. */
const local = (iso: string) => {
  const zoned = Temporal.Instant.from(iso).toZonedDateTimeISO("Asia/Ho_Chi_Minh");
  return `${zoned.toPlainDate()} ${String(zoned.toPlainTime()).slice(0, 5)}`;
};
const starts = async (user: string) => (await sessions(user)).map((item) => local(item.startAt));

const failure = (status: number, code: string) => ({ status, error: { code } });
const NOT_FOUND = failure(404, "NOT_FOUND");
const CONFLICT = failure(409, "VERSION_CONFLICT");
const invalidAt = (field: string, message: unknown = expect.any(String)) => ({
  status: 422, error: { code: "VALIDATION", details: { fields: { [field]: [message] } } },
});
const NO_SUBJECT = "Không tìm thấy môn học này. Hãy chọn môn khác.";
const revisions = async (user: string) => {
  const [row] = await admin`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${user}`;
  return row as unknown as { sync: number; plan: number };
};
const setTimezone = (user: string, zone: string) => admin`update app.profiles set timezone = ${zone} where id = ${user}`;

describe("sự kiện đơn", () => {
  it("tạo, đọc, sửa, xóa; giờ theo hồ sơ", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const { warnings, ...event } = await newEvent(user, { subjectId: subject.id, location: " B1 ", notes: "" });
    expect(warnings).toEqual([]);
    expect(event).toEqual({
      id: expect.any(String), subjectId: subject.id, kind: "meeting", title: "Họp",
      startAt: "2030-01-09T03:00:00.000Z", endAt: "2030-01-09T04:00:00.000Z",
      locked: false, location: "B1", notes: null, version: 1,
    });
    expect(await ok(user, "GET", `/events/${event.id}`)).toEqual(event);
    const saved = await patchEvent(user, event, { title: "Họp nhóm", subjectId: null, end: at("2030-01-09 12:00") });
    expect(saved.data).toEqual({
      ...event, title: "Họp nhóm", subjectId: null, endAt: "2030-01-09T05:00:00.000Z", version: 2, warnings: [],
    });
    expect(await ok(user, "DELETE", `/events/${event.id}`, undefined, { version: 2 })).toBeNull();
    expect(await call(user, "GET", `/events/${event.id}`)).toMatchObject(NOT_FOUND);
    expect(await ok(user, "GET", "/events?from=2030-01-09&to=2030-01-09")).toEqual([]);
  });

  it("danh sách lấy sự kiện chạm vào khoảng, kể cả sự kiện 31 ngày chỉ thò vào một phút", async () => {
    const user = await newUser();
    const list = async (from: string, to = from) =>
      (await ok(user, "GET", `/events?from=${from}&to=${to}`)).map((item: { title: string }) => item.title);
    await newEvent(user, { title: "đêm", ...span("2030-01-09 23:00", "2030-01-10 01:00") });
    await newEvent(user, { title: "sát", ...span("2030-01-08 23:00", "2030-01-09 00:00") });
    expect(await list("2030-01-09")).toEqual(["đêm"]);
    expect(await list("2030-01-10")).toEqual(["đêm"]);
    expect(await list("2030-01-08", "2030-01-10")).toEqual(["sát", "đêm"]);
    await newEvent(user, { title: "dài", ...span("2030-03-01 00:01", "2030-04-01 00:01") });
    expect(await list("2030-04-01")).toEqual(["dài"]);
    expect(await call(user, "GET", "/events?from=2030-01-01&to=2030-02-12")).toMatchObject(invalidAt("to"));
  });

  it("khóa thì không đổi được giờ cho đến khi mở khóa bằng lệnh riêng", async () => {
    const user = await newUser();
    const held = await newEvent(user, { locked: true });
    const later = on9("13:00", "14:00");
    expect(await patchEvent(user, held, later)).toMatchObject(failure(409, "EVENT_LOCKED"));
    expect(await patchEvent(user, held, { locked: false, ...later })).toMatchObject(failure(409, "EVENT_LOCKED"));
    expect((await patchEvent(user, held, { location: "Hội trường", ...on9("10:00", "11:00") })).status).toBe(200);
    expect((await patchEvent(user, { ...held, version: 2 }, { locked: false })).data).toMatchObject({ locked: false });
    expect((await patchEvent(user, { ...held, version: 3 }, later)).data).toMatchObject({ startAt: "2030-01-09T06:00:00.000Z" });
    // Lịch thi khóa sẵn và không mở khóa được ở đây: exams.test.ts.
    expect((await newEvent(user, { kind: "exam" })).locked).toBe(true);
    const meeting = await newEvent(user);
    expect((await patchEvent(user, meeting, { kind: "exam" })).data).toMatchObject({ kind: "exam", locked: true });
  });

  it.each([
    [{ title: " " }, "title", "Nhập tên."],
    [{ kind: "party" }, "kind", "Chọn loại sự kiện."],
    [{ start: undefined }, "start", "Chọn ngày và giờ."],
    [on9("10:00", "10:00"), "end", "Giờ kết thúc phải sau giờ bắt đầu."],
    [span("2030-01-09 10:00", "2030-02-09 10:01"), "end", "Mỗi sự kiện dài tối đa 31 ngày."],
    [{ location: "x".repeat(201) }, "location", "Địa điểm dài tối đa 200 ký tự."],
    [{ color: "red" }, "_", expect.stringContaining('"color"')],
  ])("POST %j → lỗi ở %s", async (fields, field, message) => {
    const body = { title: "Họp", kind: "meeting", ...on9("10:00", "11:00"), ...fields };
    expect(await call(a, "POST", "/events", body)).toMatchObject(invalidAt(field, message));
  });
});

describe("nhập thời khóa biểu", () => {
  it("nhiều buổi mỗi tuần trong một lần lưu; giữ múi giờ lúc tạo dù hồ sơ đổi", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const body = timetable(
      [session(), session({ weekday: 5, localStart: "13:00", localEnd: "15:00", intervalWeeks: 2, location: null })],
      { subjectId: subject.id, notes: "GV Lan" },
    );
    const { series, warnings } = await ok(user, "POST", "/event-series", body);
    expect(warnings).toEqual([]);
    expect(series).toEqual([
      { ...session(), id: expect.any(String), subjectId: subject.id, kind: "class", title: "Toán", notes: "GV Lan", timezone: "Asia/Ho_Chi_Minh", version: 1 },
      expect.objectContaining({ weekday: 5, localStart: "13:00", intervalWeeks: 2, location: null }),
    ]);
    expect(await listSeries(user)).toEqual(series);
    const [first] = await sessions(user, "2030-01-09", "2030-01-09");
    expect(first).toEqual({
      key: `series:${series[0].id}:2030-01-09`, seriesId: series[0].id, originalDate: "2030-01-09",
      startAt: "2030-01-09T00:00:00.000Z", endAt: "2030-01-09T02:00:00.000Z", location: "A1", moved: false,
      title: "Toán", kind: "class", subjectId: subject.id, timezone: "Asia/Ho_Chi_Minh", version: 1,
    });

    const before = await sessions(user);
    await setTimezone(user, "America/New_York");
    const [added] = (await ok(user, "POST", "/event-series", timetable([session({ weekday: 1 })]))).series;
    expect(added.timezone).toBe("America/New_York");
    await setTimezone(user, "Asia/Ho_Chi_Minh");
    expect((await sessions(user)).filter((item) => item.seriesId !== added.id)).toEqual(before);
    await setTimezone(user, "America/New_York");
    // Sửa giờ cũng theo múi giờ của quy tắc, cả khi tách thành quy tắc mới.
    const moved = await edit(user, series[0].id, 1, { scope: "one", occurrenceDate: "2030-01-09", patch: on9("10:00", "11:00") });
    expect(moved.status).toBe(200);
    const split = await edit(user, series[0].id, 2, { scope: "following", occurrenceDate: "2030-01-16", patch: { localStart: "08:00" } });
    expect((await getSeries(user, split.data.seriesId)).timezone).toBe("Asia/Ho_Chi_Minh");
    await setTimezone(user, "Asia/Ho_Chi_Minh");
    expect((await sessions(user, "2030-01-09", "2030-01-16")).filter((item) => item.originalDate.endsWith("9") || item.originalDate.endsWith("16")).map((item) => local(item.startAt)))
      .toEqual(["2030-01-09 10:00", "2030-01-16 08:00"]);
  });

  it("một buổi hỏng thì không lưu buổi nào, và không tăng phiên bản", async () => {
    const user = await newUser();
    const before = await revisions(user);
    const bad = timetable([session(), session({ localEnd: "06:00" })]);
    expect(await call(user, "POST", "/event-series", bad)).toMatchObject(invalidAt("sessions.1.localEnd", "Giờ kết thúc phải sau giờ bắt đầu."));
    // Hỏng ở database, sau khi buổi đầu đã được chèn.
    const failing = withActor(user, async (tx) => {
      const { createSeries } = await import("@/modules/calendar/series-service");
      const { sessions: list, ...rest } = timetable([session(), session({ weekday: 9 })]);
      return createSeries(tx, { ...rest, kind: "class", sessions: list } as Parameters<typeof createSeries>[1]);
    });
    await expect(failing).rejects.toMatchObject({ code: "23514" });
    expect(await listSeries(user)).toEqual([]);
    expect(await revisions(user)).toEqual(before);
  });

  it("bấm lưu hai lần cùng khóa → một thời khóa biểu", async () => {
    const user = await newUser();
    const key = randomUUID();
    const save = () => ok(user, "POST", "/event-series", timetable(), { key });
    const [first, second] = await Promise.all([save(), save()]);
    expect(second).toEqual(first);
    expect(await listSeries(user)).toHaveLength(1);
  });

  it.each([
    [{ weekday: 7 }, "weekday", "Chọn thứ trong tuần."],
    [{ localStart: "7:00" }, "localStart", "Giờ phải có dạng 14:30."],
    [{ localEnd: "19:01" }, "localEnd", "Mỗi buổi dài tối đa 12 giờ."],
    [{ intervalWeeks: 5 }, "intervalWeeks", "Số tuần giữa hai buổi phải từ 1 đến 4."],
    [{ endDate: "2029-12-31" }, "endDate", "Ngày kết thúc phải từ ngày bắt đầu trở đi."],
    [{ endDate: "2031-01-03" }, "endDate", "Lịch lặp kéo dài tối đa 366 ngày."],
    [{ endDate: "2030-01-01" }, "endDate", "Không có buổi nào trong khoảng ngày này."],
  ])("buổi %j → lỗi ở %s", async (fields, field, message) => {
    expect(await call(a, "POST", "/event-series", timetable([session(fields)]))).toMatchObject(invalidAt(`sessions.0.${field}`, message));
  });

  it("từ 1 đến 20 buổi", async () => {
    expect(await call(a, "POST", "/event-series", timetable([]))).toMatchObject(invalidAt("sessions", "Thêm ít nhất một buổi."));
    const many = (count: number) => Array.from({ length: count }, (_, i) => session({ weekday: i % 7 }));
    expect(await call(a, "POST", "/event-series", timetable(many(21)))).toMatchObject(invalidAt("sessions"));
    expect((await ok(await newUser(), "POST", "/event-series", timetable(many(20)))).series).toHaveLength(20);
  });
});

describe("đọc theo khoảng", () => {
  it("buổi dời vào khoảng thì có, dời ra thì không; khóa không đổi", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    const key = `series:${id}:2030-01-30`;
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-30", patch: span("2030-06-10 07:00", "2030-06-10 09:00") });
    // 10/06 nằm sau ngày cuối của quy tắc.
    expect(await sessions(user, "2030-06-10", "2030-06-10")).toMatchObject([{ key, originalDate: "2030-01-30", moved: true }]);
    expect(await sessions(user, "2030-01-28", "2030-02-03")).toEqual([]);
    await edit(user, id, 2, { scope: "one", occurrenceDate: "2030-01-30", patch: span("2030-01-31 07:00", "2030-01-31 09:00") });
    expect((await sessions(user)).find((item) => item.key === key)).toMatchObject({ startAt: "2030-01-31T00:00:00.000Z" });
    expect(await sessions(user, "2030-06-10", "2030-06-10")).toEqual([]);
  });

  it("chỉ thấy lịch của mình", async () => {
    const [x, y] = [await newUser(), await newUser()];
    await newSeries(x);
    expect(await sessions(y)).toEqual([]);
    expect(await listSeries(y)).toEqual([]);
  });
});

describe("sửa một buổi", () => {
  it("chỉ thêm một ngoại lệ; quy tắc và các buổi khác giữ nguyên", async () => {
    const user = await newUser();
    const series = await newSeries(user);
    const { data } = await edit(user, series.id, 1, {
      scope: "one", occurrenceDate: "2030-01-09", patch: { ...span("2030-01-10 13:00", "2030-01-10 15:00"), location: "B2" },
    });
    expect(data).toEqual({ seriesId: series.id, series: { ...series, version: 2 }, droppedExceptions: 0, warnings: [] });
    expect(await listSeries(user)).toEqual([{ ...series, version: 2 }]);
    expect(await starts(user)).toEqual(WEDNESDAYS.map((date) => (date === "2030-01-09" ? "2030-01-10 13:00" : `${date} 07:00`)));
    // Sửa tiếp chính buổi đó: trường không gửi giữ giá trị đã dời.
    await edit(user, series.id, 2, { scope: "one", occurrenceDate: "2030-01-09", patch: { end: at("2030-01-10 16:00") } });
    const [moved] = await sessions(user, "2030-01-10", "2030-01-10");
    expect(moved).toMatchObject({ startAt: "2030-01-10T06:00:00.000Z", endAt: "2030-01-10T09:00:00.000Z", location: "B2" });
    expect(await admin`select 1 from app.event_series_exceptions where series_id = ${series.id}`).toHaveLength(1);
  });

  it("địa điểm riêng: xóa trắng thì buổi đó không có địa điểm, giống quy tắc thì đi theo quy tắc", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    const places = async () => (await sessions(user, "2030-01-01", "2030-01-16")).map((item) => item.location);
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-02", patch: { location: "" } });
    await edit(user, id, 2, { scope: "one", occurrenceDate: "2030-01-09", patch: { ...on9("10:00", "11:00"), location: "A1" } });
    expect(await places()).toEqual([null, "A1", "A1"]);
    await edit(user, id, 3, { scope: "all", patch: { location: "C3" } });
    expect(await places()).toEqual([null, "C3", "C3"]);
  });

  it("hủy, hủy lần nữa, rồi khôi phục bằng cách gửi lại giờ", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    const one = { scope: "one", occurrenceDate: "2030-01-09" };
    expect((await remove(user, id, 1, one)).data).toEqual({ seriesId: id, droppedExceptions: 0 });
    expect((await remove(user, id, 2, one)).status).toBe(200);
    expect((await starts(user)).slice(0, 2)).toEqual(["2030-01-02 07:00", "2030-01-16 07:00"]);
    // Màn hình chỉ khôi phục được buổi mà nó thấy.
    expect((await ok(user, "GET", `/event-series/${id}`)).exceptions).toEqual([{ occurrenceDate: "2030-01-09", action: "cancelled", startAt: null, endAt: null, location: null }]);
    // Chỉ đổi địa điểm thì không được âm thầm khôi phục buổi đã hủy.
    expect(await edit(user, id, 3, { ...one, patch: { location: "B2" } })).toMatchObject(invalidAt("patch.start", expect.stringContaining("đã bị hủy")));
    expect((await edit(user, id, 3, { ...one, patch: on9("07:00", "09:00") })).status).toBe(200);
    expect(await sessions(user, "2030-01-09", "2030-01-09")).toMatchObject([{ moved: false }]);
  });

  it("ngày không có buổi, giờ sai, thiếu hay thừa trường đều bị từ chối", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { intervalWeeks: 2 });
    const one = (occurrenceDate: string, patch: object) => edit(user, id, 1, { scope: "one", occurrenceDate, patch });
    const none = invalidAt("occurrenceDate", "Lịch này không có buổi nào vào ngày đó.");
    for (const date of ["2030-01-09", "2030-01-03", "2029-12-19", "2030-03-13"]) {
      expect(await one(date, { location: "x" })).toMatchObject(none);
      expect(await edit(user, id, 1, { scope: "following", occurrenceDate: date, patch: { location: "x" } })).toMatchObject(none);
      expect(await remove(user, id, 1, { scope: "one", occurrenceDate: date })).toMatchObject(none);
      expect(await remove(user, id, 1, { scope: "following", occurrenceDate: date })).toMatchObject(none);
    }
    expect(await one("2030-01-02", { end: at("2030-01-02 07:00") })).toMatchObject(invalidAt("patch.end", "Giờ kết thúc phải sau giờ bắt đầu."));
    expect(await one("2030-01-02", { end: at("2030-01-02 19:01") })).toMatchObject(invalidAt("patch.end", "Mỗi buổi dài tối đa 12 giờ."));
    expect(await one("2030-01-02", {})).toMatchObject(invalidAt("patch", "Không có thay đổi nào để lưu."));
    expect(await one("2030-01-02", { title: "x" })).toMatchObject({ status: 422 });
    expect(await edit(user, id, 1, { scope: "some", patch: {} })).toMatchObject(invalidAt("scope", expect.stringContaining("Chọn phạm vi")));
    expect(await edit(user, id, 1, { scope: "following", occurrenceDate: "2030-01-16", patch: { startDate: "2030-01-20" } })).toMatchObject({ status: 422 });
    expect(await edit(user, id, 1, { scope: "all", patch: { endDate: "2030-01-01" } })).toMatchObject(invalidAt("patch.endDate"));
    expect((await getSeries(user, id)).version).toBe(1);
  });
});

describe("từ buổi này trở đi", () => {
  it("cách tuần: quy tắc cũ dừng trước, quy tắc mới bắt đầu đúng ngày, không mất, không đôi, không lệch nhịp", async () => {
    const user = await newUser();
    const old = await newSeries(user, { intervalWeeks: 2 });
    expect(await starts(user)).toEqual(EVERY_OTHER.map((date) => `${date} 07:00`));
    const { data } = await edit(user, old.id, 1, {
      scope: "following", occurrenceDate: "2030-01-30", patch: { localStart: "13:00", localEnd: "15:00" },
    });
    expect(data).toEqual({ seriesId: data.series.id, series: await getSeries(user, data.seriesId), droppedExceptions: 0, warnings: [] });
    expect(data.seriesId).not.toBe(old.id);
    expect(await getSeries(user, old.id)).toEqual({ ...old, endDate: "2030-01-29", version: 2 });
    expect(await getSeries(user, data.seriesId)).toEqual({
      ...old, id: data.seriesId, startDate: "2030-01-30", localStart: "13:00", localEnd: "15:00", version: 1,
    });
    expect(await starts(user)).toEqual(EVERY_OTHER.map((date) => `${date} ${date < "2030-01-30" ? "07:00" : "13:00"}`));
  });

  it("tách nhiều lần, ở từng buổi một, vẫn đủ các buổi", async () => {
    const user = await newUser();
    let { id } = await newSeries(user, { intervalWeeks: 2 });
    for (const [i, date] of EVERY_OTHER.slice(1).entries()) {
      const { data } = await edit(user, id, 1, { scope: "following", occurrenceDate: date, patch: { location: `P${i}` } });
      id = data.seriesId;
      expect(await starts(user)).toEqual(EVERY_OTHER.map((day) => `${day} 07:00`));
    }
    expect((await sessions(user)).map((item) => item.location)).toEqual(["A1", "P0", "P1", "P2", "P3"]);
  });

  it("ngoại lệ về sau chuyển theo, ngoại lệ trước đó ở lại; buổi cũ dời ra sau ngày tách không bị mất", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09", patch: span("2030-02-01 07:00", "2030-02-01 09:00") });
    await remove(user, id, 2, { scope: "one", occurrenceDate: "2030-01-23" });
    await edit(user, id, 3, { scope: "one", occurrenceDate: "2030-02-06", patch: span("2030-01-03 07:00", "2030-01-03 09:00") });
    const before = (await sessions(user)).map((item) => [item.originalDate, item.startAt]);
    const { data } = await edit(user, id, 4, { scope: "following", occurrenceDate: "2030-01-16", patch: { title: "Giải tích" } });
    expect(data.droppedExceptions).toBe(0);
    const after = await sessions(user);
    expect(after.map((item) => [item.originalDate, item.startAt])).toEqual(before);
    for (const item of after) {
      const isNew = item.originalDate >= "2030-01-16";
      expect(item).toMatchObject({ seriesId: isNew ? data.seriesId : id, title: isNew ? "Giải tích" : "Toán" });
      expect(item.key).toBe(`series:${item.seriesId}:${item.originalDate}`);
    }
  });

  it("tại buổi đầu tiên: như sửa tất cả, không để lại quy tắc rỗng", async () => {
    const user = await newUser();
    const series = await newSeries(user);
    const { data } = await edit(user, series.id, 1, { scope: "following", occurrenceDate: "2030-01-02", patch: { title: "Lý" } });
    expect(data).toMatchObject({ seriesId: series.id, series: { title: "Lý", version: 2 } });
    expect(await listSeries(user)).toEqual([{ ...series, title: "Lý", version: 2 }]);
  });

  it("đổi thứ: ngoại lệ về sau bị bỏ và được đếm; mỗi buổi chuyển trong tuần của nó, kể cả lịch cách tuần", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { intervalWeeks: 2 });
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-02", patch: { location: "B2" } });
    await remove(user, id, 2, { scope: "one", occurrenceDate: "2030-01-30" });
    await edit(user, id, 3, { scope: "one", occurrenceDate: "2030-02-13", patch: span("2030-02-14 07:00", "2030-02-14 09:00") });
    const { data } = await edit(user, id, 4, { scope: "following", occurrenceDate: "2030-01-16", patch: { weekday: 1 } });
    expect(data.droppedExceptions).toBe(2);
    // Thứ Tư 16/01, 30/01, 13/02, 27/02 thành thứ Hai cùng tuần.
    expect(await starts(user)).toEqual(["2030-01-02 07:00", "2030-01-14 07:00", "2030-01-28 07:00", "2030-02-11 07:00", "2030-02-25 07:00"]);
    expect((await sessions(user))[0].location).toBe("B2");
  });

  it("đổi thứ ở buổi cuối vẫn còn buổi đó; ngày cuối do người dùng gửi mà không còn buổi nào → 422, quy tắc cũ không bị cắt", async () => {
    const user = await newUser();
    const series = await newSeries(user, { endDate: "2030-02-27" });
    const last = { scope: "following", occurrenceDate: "2030-02-27" };
    expect(await edit(user, series.id, 1, { ...last, patch: { weekday: 5, endDate: "2030-02-28" } })).toMatchObject(invalidAt("patch.endDate"));
    expect(await listSeries(user)).toEqual([series]);
    const { data } = await edit(user, series.id, 1, { ...last, patch: { weekday: 5 } });
    expect(data.series).toMatchObject({ startDate: "2030-03-01", endDate: "2030-03-01" });
    expect(await starts(user)).toEqual([...WEDNESDAYS.slice(0, -1), "2030-03-01"].map((date) => `${date} 07:00`));
  });
});

describe("sửa tất cả", () => {
  it("đổi giờ: buổi đã dời đứng yên, buổi đã hủy vẫn hủy", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { endDate: "2030-01-23" });
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09", patch: on9("15:00", "17:00") });
    await remove(user, id, 2, { scope: "one", occurrenceDate: "2030-01-16" });
    const { data } = await edit(user, id, 3, { scope: "all", patch: { localStart: "08:00" } });
    expect(data).toEqual({ seriesId: id, series: await getSeries(user, id), droppedExceptions: 0, warnings: [] });
    expect(await starts(user)).toEqual(["2030-01-02 08:00", "2030-01-09 15:00", "2030-01-23 08:00"]);
  });

  it("đổi thứ hoặc rút ngắn: ngoại lệ không còn buổi bị bỏ, và không sống lại khi đổi về như cũ", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { endDate: "2030-01-23" });
    await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-23" });
    expect((await edit(user, id, 2, { scope: "all", patch: { endDate: "2030-01-20" } })).data.droppedExceptions).toBe(1);
    expect((await edit(user, id, 3, { scope: "all", patch: { endDate: "2030-01-23" } })).data.droppedExceptions).toBe(0);
    expect(await starts(user)).toEqual(WEDNESDAYS.slice(0, 4).map((date) => `${date} 07:00`));
    // Hủy lại chính buổi đó vẫn được.
    await remove(user, id, 4, { scope: "one", occurrenceDate: "2030-01-23" });
    expect(await starts(user)).toHaveLength(3);
  });
});

describe("đổi thứ không làm mất hay thêm buổi", () => {
  it("lịch do một lần tách tạo ra, rồi đổi thứ của tất cả sang ngày sớm hơn", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { intervalWeeks: 2 });
    const split = await edit(user, id, 1, { scope: "following", occurrenceDate: "2030-01-30", patch: { title: "Lý" } });
    const { data } = await edit(user, split.data.seriesId, 1, { scope: "all", patch: { weekday: 1 } });
    expect(data.series).toMatchObject({ startDate: "2030-01-28", endDate: "2030-02-25", version: 2 });
    expect(await starts(user)).toEqual(["2030-01-02", "2030-01-16", "2030-01-28", "2030-02-11", "2030-02-25"].map((date) => `${date} 07:00`));
  });

  it("ngày bắt đầu bị đẩy ra trước năm 2000 → 422", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { weekday: 6, startDate: "2000-01-01", endDate: "2000-02-01" });
    expect(await edit(user, id, 1, { scope: "all", patch: { weekday: 1 } })).toMatchObject(invalidAt("patch.weekday"));
  });
});

describe("xóa lịch lặp", () => {
  it("từ buổi này trở đi: phần trước còn nguyên, báo số ngoại lệ bị bỏ; tại buổi đầu thì xóa cả lịch", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09" });
    await edit(user, id, 2, { scope: "one", occurrenceDate: "2030-02-20", patch: span("2030-01-05 07:00", "2030-01-05 09:00") });
    expect((await remove(user, id, 3, { scope: "following", occurrenceDate: "2030-01-30" })).data).toEqual({ seriesId: id, droppedExceptions: 1 });
    expect(await starts(user)).toEqual(["2030-01-02 07:00", "2030-01-16 07:00", "2030-01-23 07:00"]);
    expect((await remove(user, id, 4, { scope: "following", occurrenceDate: "2030-01-02" })).data).toEqual({ seriesId: id, droppedExceptions: 1 });
    expect(await listSeries(user)).toEqual([]);
    expect(await call(user, "GET", `/event-series/${id}`)).toMatchObject(NOT_FOUND);
  });

  it("tất cả: xóa mềm, không còn buổi nào, kể cả buổi đã dời", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09", patch: on9("15:00", "17:00") });
    expect((await remove(user, id, 2, { scope: "all" })).data).toEqual({ seriesId: id, droppedExceptions: 1 });
    expect(await sessions(user)).toEqual([]);
    expect(await admin`select 1 from app.event_series where id = ${id} and deleted_at is not null`).toHaveLength(1);
  });
});

describe("trùng lịch chỉ cảnh báo", () => {
  it("sự kiện với sự kiện, buổi học và phiên; chạm đầu cuối thì không", async () => {
    const user = await newUser();
    const [meeting, series] = [await newEvent(user, on9("08:00", "10:00")), await newSeries(user)];
    const block = await newBlock(user, on9("08:30", "09:30"));
    await newEvent(user, { title: "sau", ...on9("10:00", "11:00") });
    const { id, warnings } = await newEvent(user, on9("08:30", "10:00"));
    const clash = (type: string, other: { id: string }, title: string, start: string, end: string) => ({
      itemId: id, type, id: other.id, title, count: 1, startAt: `2030-01-09T${start}:00.000Z`, endAt: `2030-01-09T${end}:00.000Z`,
    });
    expect(warnings).toEqual([
      clash("series", series, "Toán", "00:00", "02:00"),
      clash("event", meeting, "Họp", "01:00", "03:00"),
      clash("block", { id: block.id }, "Bài tập", "01:30", "02:30"),
    ]);
    expect((await patchEvent(user, { id, version: 1 }, on9("11:00", "12:00"))).data.warnings).toEqual([]);
  });

  it("thời khóa biểu: các buổi cùng lần lưu trùng nhau, trùng quy tắc khác, đếm số lần", async () => {
    const user = await newUser();
    const other = await newSeries(user, { intervalWeeks: 2 });
    const body = timetable([session({ localStart: "08:00", localEnd: "10:00" }), session({ localStart: "09:30", localEnd: "11:00" })]);
    const { series: [first, second], warnings } = await ok(user, "POST", "/event-series", body);
    const pairs = warnings.map((item: { itemId: string; id: string; count: number }) => [item.itemId, item.id, item.count]);
    expect(pairs).toHaveLength(3);
    expect(pairs).toEqual(expect.arrayContaining([[first.id, other.id, 5], [first.id, second.id, 9], [second.id, first.id, 9]]));
  });

  it("dời một buổi chỉ xét buổi đó, và báo cả khi đè lên buổi khác của cùng lịch", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    const event = await newEvent(user, on9("08:00", "09:00")); // trùng buổi 09/01
    const move = (version: number, time: object) => edit(user, id, version, { scope: "one", occurrenceDate: "2030-01-16", patch: time });
    expect((await move(1, span("2030-01-17 07:00", "2030-01-17 09:00"))).data.warnings).toEqual([]);
    expect((await move(2, on9("07:30", "08:30"))).data.warnings).toMatchObject([{ type: "series", id }, { type: "event", id: event.id }]);
    expect((await edit(user, id, 3, { scope: "all", patch: { title: "Lý" } })).data.warnings).toHaveLength(2);
  });

  it("phiên ẩn của task đã xong không gây cảnh báo; buổi đã hủy cũng không", async () => {
    const user = await newUser();
    const block = await newBlock(user, on9("08:00", "09:00"));
    await admin`update app.time_blocks set placement = 'hidden' where id = ${block.id}`;
    const { id } = await newSeries(user);
    await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09" });
    expect((await newEvent(user, on9("08:00", "09:00"))).warnings).toEqual([]);
  });
});

describe("OVERLAP của phiên làm việc", () => {
  const conflicts = async (user: string, day = "2030-01-09") =>
    (await ok(user, "GET", `/time-blocks?from=${day}&to=${day}`)).map((item: { conflict: string }) => item.conflict);

  it("tính lúc đọc: có khi trùng sự kiện hoặc buổi học, hết khi lịch cố định dời đi; vẫn lưu được", async () => {
    const user = await newUser();
    const { id } = await newSeries(user);
    const block = await newBlock(user, on9("08:00", "10:00"));
    expect(block.conflict).toBe("OVERLAP");
    expect(await conflicts(user)).toEqual(["OVERLAP"]);
    await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09" });
    expect(await conflicts(user)).toEqual([null]);
    const event = await newEvent(user, on9("09:00", "09:30"));
    expect(await ok(user, "GET", `/time-blocks/${block.id}`)).toMatchObject({ conflict: "OVERLAP", version: 1 });
    await patchEvent(user, event, on9("10:00", "11:00"));
    expect(await conflicts(user)).toEqual([null]);
  });

  it("phiên qua nửa đêm trùng ở phần nằm ngoài khoảng đang xem: cả hai ngày báo như nhau", async () => {
    const user = await newUser();
    await newBlock(user, span("2030-01-09 23:00", "2030-01-10 02:00"));
    await newEvent(user, span("2030-01-10 01:00", "2030-01-10 03:00"));
    expect(await conflicts(user, "2030-01-09")).toEqual(["OVERLAP"]);
    expect(await conflicts(user, "2030-01-10")).toEqual(["OVERLAP"]);
  });

  it("vừa trễ hạn vừa trùng → DEADLINE_MOVED; phiên displaced không tính là trùng", async () => {
    const user = await newUser();
    await newEvent(user, on9("08:00", "09:00"));
    expect((await newBlock(user, on9("08:00", "09:00"), { date: "2030-01-08" })).conflict).toBe("DEADLINE_MOVED");
    const other = await newBlock(user, on9("09:00", "10:00"));
    await newEvent(user, on9("09:00", "10:00"));
    await admin`update app.time_blocks set placement = 'displaced' where id = ${other.id}`;
    expect(await ok(user, "GET", `/time-blocks/${other.id}`)).toMatchObject({ displaced: true, conflict: null });
  });
});

describe("môn học", () => {
  it("xóa môn: sự kiện và lịch lặp còn lại, thôi thuộc môn đó, tăng version", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    const { warnings: _, ...event } = await newEvent(user, { subjectId: subject.id });
    const { series: [series] } = await ok(user, "POST", "/event-series", timetable([session()], { subjectId: subject.id }));
    const loose = await newEvent(user, on9("20:00", "21:00"));
    await ok(user, "DELETE", `/subjects/${subject.id}`, undefined, { version: 1 });
    expect(await ok(user, "GET", `/events/${event.id}`)).toEqual({ ...event, subjectId: null, version: 2 });
    expect(await getSeries(user, series.id)).toEqual({ ...series, subjectId: null, version: 2 });
    expect((await ok(user, "GET", `/events/${loose.id}`)).version).toBe(1);
  });

  it("xóa môn và gắn lịch vào đó cùng lúc không để lại liên kết tới môn đã xóa", async () => {
    const user = await newUser();
    for (let i = 0; i < 5; i++) {
      const subjectId = (await newSubject(user)).id;
      const [removed, ...added] = await Promise.all([
        call(user, "DELETE", `/subjects/${subjectId}`, undefined, { version: 1 }),
        call(user, "POST", "/events", { title: "x", kind: "other", subjectId, ...on9("10:00", "11:00") }),
        call(user, "POST", "/event-series", timetable([session()], { subjectId })),
      ]);
      expect(removed.status).toBe(200);
      for (const { status } of added) expect([200, 422]).toContain(status);
      const [{ left }] = await admin`select (select count(*) from app.calendar_events where subject_id = ${subjectId})::int
        + (select count(*) from app.event_series where subject_id = ${subjectId})::int as left`;
      expect(left).toBe(0);
    }
  });

  it("môn của người khác, không có hoặc đã xóa → cùng một lỗi", async () => {
    const [theirs, gone, event, series] = [await newSubject(b), await newSubject(a), await newEvent(a), await newSeries(a)];
    await ok(a, "DELETE", `/subjects/${gone.id}`, undefined, { version: 1 });
    for (const subjectId of [theirs.id, gone.id, randomUUID()]) {
      const refused = invalidAt("subjectId", NO_SUBJECT);
      expect(await call(a, "POST", "/events", { title: "x", kind: "other", subjectId, ...on9("10:00", "11:00") })).toMatchObject(refused);
      expect(await patchEvent(a, event, { subjectId })).toMatchObject(refused);
      expect(await call(a, "POST", "/event-series", timetable([session()], { subjectId }))).toMatchObject(refused);
      for (const scope of [{ scope: "all" }, { scope: "following", occurrenceDate: "2030-01-16" }]) {
        expect(await edit(a, series.id, 1, { ...scope, patch: { subjectId } })).toMatchObject(invalidAt("patch.subjectId", NO_SUBJECT));
      }
    }
  });
});

describe("phiên bản và đồng bộ", () => {
  it("bản cũ → VERSION_CONFLICT; không có, đã xóa hoặc của người khác → NOT_FOUND", async () => {
    const user = await newUser();
    const [event, series] = [await newEvent(user), await newSeries(user)];
    await patchEvent(user, event, { title: "x" });
    await edit(user, series.id, 1, { scope: "all", patch: { title: "x" } });
    const commands: [string, string, object | undefined][] = [
      ["PATCH", `/events/${event.id}`, { title: "y" }],
      ["DELETE", `/events/${event.id}`, undefined],
    ];
    const one = { occurrenceDate: "2030-01-16" };
    for (const scope of ["one", "following", "all"]) {
      const target = scope === "all" ? { scope } : { scope, ...one };
      commands.push(["PATCH", `/event-series/${series.id}`, { ...target, patch: { location: "y" } }]);
      commands.push(["DELETE", `/event-series/${series.id}`, target]);
    }
    for (const [method, path, body] of commands) {
      expect(await call(user, method, path, body, { version: 1 })).toMatchObject(CONFLICT);
      expect(await call(b, method, path, body, { version: 2 })).toMatchObject(NOT_FOUND);
      expect(await call(user, method, path, body)).toMatchObject(invalidAt("If-Match"));
    }
    expect(await call(b, "GET", `/events/${event.id}`)).toMatchObject(NOT_FOUND);
    expect(await call(b, "GET", `/event-series/${series.id}`)).toMatchObject(NOT_FOUND);
    await ok(user, "DELETE", `/events/${event.id}`, undefined, { version: 2 });
    await ok(user, "DELETE", `/event-series/${series.id}`, { scope: "all" }, { version: 2 });
    for (const [method, path, body] of commands) {
      expect(await call(user, method, path, body, { version: 3 })).toMatchObject(NOT_FOUND);
    }
  });

  it("hai thiết bị cùng tách một lịch cách tuần: đúng một lệnh thành công, không buổi nào bị nhân đôi", async () => {
    const user = await newUser();
    const { id } = await newSeries(user, { intervalWeeks: 2 });
    const split = (occurrenceDate: string) => edit(user, id, 1, { scope: "following", occurrenceDate, patch: { title: "Lý" } });
    const results = await Promise.all([split("2030-01-16"), split("2030-01-30")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await starts(user)).toEqual(EVERY_OTHER.map((date) => `${date} 07:00`));
  });

  it("mỗi lệnh ghi tăng sync_rev và plan_rev đúng một; lệnh hỏng và lệnh đọc không tăng gì", async () => {
    const user = await newUser();
    let { sync, plan } = await revisions(user);
    const run = async <T>(label: string, command: () => Promise<T>): Promise<T> => {
      const result = await command();
      expect({ label, ...(await revisions(user)) }).toEqual({ label, sync: ++sync, plan: ++plan });
      return result;
    };
    const event = await run("tạo sự kiện", () => newEvent(user));
    await run("sửa sự kiện", () => patchEvent(user, event, { title: "x" }));
    const [first] = (await run("nhập 3 buổi", () =>
      ok(user, "POST", "/event-series", timetable([session(), session({ weekday: 4 }), session({ weekday: 5 })])))).series;
    await run("dời một buổi", () => edit(user, first.id, 1, { scope: "one", occurrenceDate: "2030-01-16", patch: { location: "x" } }));
    await run("sửa tất cả", () => edit(user, first.id, 2, { scope: "all", patch: { title: "x" } }));
    const { data } = await run("tách", () => edit(user, first.id, 3, { scope: "following", occurrenceDate: "2030-01-09", patch: { title: "y" } }));
    await run("hủy một buổi", () => remove(user, data.seriesId, 1, { scope: "one", occurrenceDate: "2030-01-30" }));
    await run("xóa từ đây", () => remove(user, data.seriesId, 2, { scope: "following", occurrenceDate: "2030-01-23" }));

    await patchEvent(user, event, { title: "cũ" });
    await edit(user, first.id, 1, { scope: "all", patch: { title: "cũ" } });
    await edit(user, first.id, 4, { scope: "following", occurrenceDate: "2030-01-03", patch: { title: "cũ" } });
    await call(user, "POST", "/events", { title: "x", kind: "other", subjectId: randomUUID(), ...on9("10:00", "11:00") });
    await listSeries(user);
    await ok(user, "GET", "/events?from=2030-01-01&to=2030-01-31");
    expect(await revisions(user)).toEqual({ sync, plan });

    await run("xóa tất cả", () => remove(user, first.id, 4, { scope: "all" }));
    await run("xóa sự kiện", () => ok(user, "DELETE", `/events/${event.id}`, undefined, { version: 2 }));
  });
});

describe("database tự bảo vệ", () => {
  it("môn hoặc quy tắc của người khác bị khóa ngoại từ chối", async () => {
    const [subject, series] = [await newSubject(b), await newSeries(b)];
    const mine = await newSeries(a);
    for (const run of [
      (tx: Tx) => tx`insert into app.calendar_events (owner_id, subject_id, kind, title, start_at, end_at)
        values (${a}, ${subject.id}, 'other', 'x', '2030-01-01', '2030-01-02')`,
      (tx: Tx) => tx`insert into app.event_series (user_id, subject_id, kind, title, weekday, local_start, local_end, timezone, start_date, end_date)
        values (${a}, ${subject.id}, 'other', 'x', 3, '07:00', '08:00', 'UTC', '2030-01-01', '2030-02-01')`,
      (tx: Tx) => tx`update app.event_series set subject_id = ${subject.id} where id = ${mine.id}`,
      (tx: Tx) => tx`insert into app.event_series_exceptions (series_id, occurrence_date, user_id, action)
        values (${series.id}, '2030-01-09', ${a}, 'cancelled')`,
    ]) await expect(withActor(a, run)).rejects.toMatchObject({ code: "23503" });
  });

  it("RLS và quyền: không thấy, không sửa, không tạo hộ; không xóa hẳn, không đổi chủ hay múi giờ của quy tắc", async () => {
    const [x, y] = [await newUser(), await newUser()];
    for (const user of [x, y]) {
      await newEvent(user);
      const { id } = await newSeries(user);
      await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09" });
    }
    const [theirs] = await listSeries(y);
    await withActor(x, async (tx) => {
      for (const table of ["calendar_events", "event_series", "event_series_exceptions"]) {
        expect(await tx`select 1 from ${tx(`app.${table}`)}`).toHaveLength(1);
        expect((await tx`update ${tx(`app.${table}`)} set updated_at = now()`).count).toBe(1);
      }
    });
    for (const run of [
      (tx: Tx) => tx`insert into app.calendar_events (owner_id, kind, title, start_at, end_at) values (${y}, 'other', 'x', '2030-01-01', '2030-01-02')`,
      (tx: Tx) => tx`insert into app.event_series (user_id, kind, title, weekday, local_start, local_end, timezone, start_date, end_date)
        values (${y}, 'other', 'x', 3, '07:00', '08:00', 'UTC', '2030-01-01', '2030-02-01')`,
      (tx: Tx) => tx`insert into app.event_series_exceptions (series_id, occurrence_date, user_id, action)
        values (${theirs.id}, '2030-01-16', ${y}, 'cancelled')`,
      (tx: Tx) => tx`delete from app.calendar_events`,
      (tx: Tx) => tx`delete from app.event_series`,
      (tx: Tx) => tx`delete from app.event_series_exceptions`,
      (tx: Tx) => tx`update app.calendar_events set owner_id = ${y}`,
      (tx: Tx) => tx`update app.event_series set user_id = ${y}`,
      (tx: Tx) => tx`update app.event_series set timezone = 'UTC'`,
      (tx: Tx) => tx`update app.event_series_exceptions set user_id = ${y}`,
    ]) await expect(withActor(x, run)).rejects.toMatchObject({ code: "42501" });
  });

  it.each([
    ["calendar_events", { end_at: "2030-01-09T03:00:00Z" }],
    ["calendar_events", { end_at: "2030-02-09T03:00:01Z" }],
    ["calendar_events", { kind: "party" }],
    ["event_series", { local_end: "07:00" }],
    ["event_series", { local_end: "19:01" }],
    ["event_series", { local_start: "13:00", local_end: "24:00" }],
    ["event_series", { weekday: 7 }],
    ["event_series", { interval_weeks: 0 }],
    ["event_series", { interval_weeks: 5 }],
    ["event_series", { end_date: "2031-01-03" }],
    ["event_series", { end_date: "2029-12-31" }],
    ["event_series", { end_date: "2030-01-01" }], // không có thứ Tư nào
    ["event_series_exceptions", { action: "cancelled" }],
    ["event_series_exceptions", { start_at: null }],
    ["event_series_exceptions", { end_at: "2030-01-09T00:00:00Z" }],
    ["event_series_exceptions", { end_at: "2030-01-09T14:00:01Z" }],
  ])("%s từ chối %j", async (table, values) => {
    const user = await newUser();
    await newEvent(user);
    const { id } = await newSeries(user);
    await edit(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09", patch: { location: "x" } });
    await expect(withActor(user, (tx) => tx`update ${tx(`app.${table}`)} set ${tx(values)}`)).rejects.toMatchObject({ code: "23514" });
  });

  it("xóa tài khoản xóa hết lịch", async () => {
    const user = await newUser();
    const subject = await newSubject(user);
    await newEvent(user, { subjectId: subject.id });
    const { series: [{ id }] } = await ok(user, "POST", "/event-series", timetable([session()], { subjectId: subject.id }));
    await remove(user, id, 1, { scope: "one", occurrenceDate: "2030-01-09" });
    await admin`delete from auth.users where id = ${user}`;
    expect(await admin`select 1 from app.event_series_exceptions where series_id = ${id}`).toHaveLength(0);
    expect(await admin`select 1 from app.calendar_events where owner_id = ${user}`).toHaveLength(0);
  });
});
