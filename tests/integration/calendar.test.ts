import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/calendar/route";
import { createSubject } from "@/modules/academic/service";
import type { CalendarItem } from "@/modules/calendar/domain";
import { createEvent } from "@/modules/calendar/event-service";
import { deleteSeries, createSeries, editSeries } from "@/modules/calendar/series-service";
import { createBlock, listBlocks } from "@/modules/calendar/service";
import { createTask, transitionTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { route } from "@/shared/http/route";
import { admin, cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
vi.mock("@/shared/db/client", { spy: true });
afterAll(cleanup);

const newUser = async () => (await createUser()).id;
async function call(user: string, query: string) {
  const response = await actor.run(user, () => GET(new Request(`http://studyos.test/api/v1/calendar?${query}`), { params: undefined }));
  const { data, error } = await response.json();
  return { status: response.status, data: data as CalendarItem[], error };
}
async function calendar(user: string, query = "from=2030-01-07&to=2030-01-13") {
  const { status, data, error } = await call(user, query);
  expect({ status, error }).toEqual({ status: 200, error: undefined });
  return data;
}
const keys = (items: CalendarItem[]) => items.map((item) => item.key);

const at = (text: string) => ({ date: text.slice(0, 10), time: text.slice(11) });
const span = (start: string, end: string) => ({ start: at(start), end: at(end) });
const on9 = (start: string, end: string) => span(`2030-01-09 ${start}`, `2030-01-09 ${end}`);
const subject = (tx: Tx, name: string, color: "tasks" | "exams") =>
  createSubject(tx, { name, color, newSemester: { name: "HK1" } });
/** Thứ Tư 07:00–09:00. */
const weekly = (tx: Tx, fields: object = {}, subjectId?: string) =>
  createSeries(tx, {
    title: "Toán", kind: "class", subjectId,
    sessions: [{ weekday: 3, localStart: "07:00", localEnd: "09:00", startDate: "2030-01-01", endDate: "2030-02-28", intervalWeeks: 1, ...fields }],
  }).then(({ series }) => series[0]);

/** Một tuần có đủ bốn nguồn, hai môn. */
async function week() {
  const user = await newUser();
  return withActor(user, async (tx) => {
    const [math, physics] = [await subject(tx, "Toán", "tasks"), await subject(tx, "Lý", "exams")];
    const task = await createTask(tx, { title: "Bài tập", subjectId: math.id, due: { date: "2030-01-10" } });
    const block = await createBlock(tx, { taskId: task.id, ...on9("08:00", "10:00") });
    const series = await weekly(tx, { location: "A1" }, math.id);
    const exam = await createEvent(tx, { title: "Thi Lý", kind: "exam", subjectId: physics.id, ...on9("13:00", "15:00") });
    const meeting = await createEvent(tx, { title: "Họp", kind: "meeting", ...on9("20:00", "21:00") });
    return { user, math, physics, task, block, series, exam, meeting };
  });
}

describe("GET /calendar", () => {
  it("gộp bốn nguồn, mỗi mục đủ thông tin để vẽ và sửa, xếp theo giờ", async () => {
    const { user, math, physics, task, block, series, exam, meeting } = await week();
    const none = { endAt: null, subjectId: null, color: null, location: null, moved: false, conflict: null, completed: false, taskId: null, hubTaskId: null, hub: null, originalDate: null, timezone: null, studyPlanId: null, studyKind: null };
    expect(await calendar(user)).toEqual([
      { ...none, key: `series:${series.id}:2030-01-09`, kind: "class", source: "series", sourceId: series.id, version: 1, title: "Toán",
        startAt: "2030-01-09T00:00:00.000Z", endAt: "2030-01-09T02:00:00.000Z", subjectId: math.id, color: "tasks", location: "A1",
        locked: false, originalDate: "2030-01-09", timezone: "Asia/Ho_Chi_Minh" },
      { ...none, key: `block:${block.id}`, kind: "block", source: "block", sourceId: block.id, version: 1, title: "Bài tập",
        startAt: "2030-01-09T01:00:00.000Z", endAt: "2030-01-09T03:00:00.000Z", subjectId: math.id, color: "tasks",
        locked: false, conflict: "OVERLAP", taskId: task.id },
      { ...none, key: `event:${exam.id}`, kind: "exam", source: "event", sourceId: exam.id, version: 1, title: "Thi Lý",
        startAt: "2030-01-09T06:00:00.000Z", endAt: "2030-01-09T08:00:00.000Z", subjectId: physics.id, color: "exams", locked: true },
      { ...none, key: `event:${meeting.id}`, kind: "event", source: "event", sourceId: meeting.id, version: 1, title: "Họp",
        startAt: "2030-01-09T13:00:00.000Z", endAt: "2030-01-09T14:00:00.000Z", locked: false },
      { ...none, key: `task:${task.id}:due`, kind: "deadline", source: "task", sourceId: task.id, version: 1, title: "Bài tập",
        startAt: "2030-01-10T16:59:00.000Z", subjectId: math.id, color: "tasks", locked: true, taskId: task.id },
    ]);
  });

  it("sự kiện loại lớp học là class; lịch lặp loại khác là event", async () => {
    const user = await newUser();
    await withActor(user, async (tx) => {
      await createEvent(tx, { title: "Học bù", kind: "class", ...on9("10:00", "11:00") });
      await createSeries(tx, { title: "CLB", kind: "other", sessions: [
        { weekday: 3, localStart: "18:00", localEnd: "19:00", startDate: "2030-01-01", endDate: "2030-02-01", intervalWeeks: 1 }] });
    });
    expect((await calendar(user)).map((item) => [item.source, item.kind])).toEqual([["event", "class"], ["series", "event"]]);
  });

  it("lọc theo môn và loại; bộ lọc không làm mất cảnh báo trùng", async () => {
    const { user, math, physics, task, block, series, exam, meeting } = await week();
    const W = "from=2030-01-07&to=2030-01-13";
    expect(keys(await calendar(user, `${W}&kinds=block`))).toEqual([`block:${block.id}`]);
    expect((await calendar(user, `${W}&kinds=block`))[0].conflict).toBe("OVERLAP");
    expect(keys(await calendar(user, `${W}&kinds=event,deadline`))).toEqual([`event:${meeting.id}`, `task:${task.id}:due`]);
    expect(keys(await calendar(user, `${W}&subjectIds=${physics.id}`))).toEqual([`event:${exam.id}`]);
    expect(await calendar(user, `${W}&subjectIds=${math.id},${physics.id}`)).toHaveLength(4);
    expect(keys(await calendar(user, `${W}&subjectIds=${math.id}&kinds=class,exam`))).toEqual([`series:${series.id}:2030-01-09`]);
    expect(await calendar(user, `${W}&subjectIds=${randomUUID()}`)).toEqual([]);
  });

  it("buổi dời giữ khóa gốc và hiện ở ngày mới, buổi hủy mất; phiên đã dời khỏi khoảng không để lại gì", async () => {
    const { user, series } = await week();
    const key = `series:${series.id}:2030-01-09`;
    await withActor(user, (tx) => editSeries(tx, series.id, {
      scope: "one", occurrenceDate: "2030-01-09", version: 1, patch: span("2030-01-20 07:00", "2030-01-20 09:00"),
    }));
    expect(keys(await calendar(user))).not.toContain(key);
    const [moved] = await calendar(user, "from=2030-01-20&to=2030-01-20");
    expect(moved).toMatchObject({ key, originalDate: "2030-01-09", moved: true, version: 2, startAt: "2030-01-20T00:00:00.000Z" });
    await withActor(user, (tx) => deleteSeries(tx, series.id, { scope: "one", occurrenceDate: "2030-01-09", version: 2 }));
    expect(await calendar(user, "from=2030-01-20&to=2030-01-20")).toEqual([]);
  });

  it("task xong: hạn chót còn và được đánh dấu, phiên tương lai ẩn; phiên displaced không hiện", async () => {
    const { user, task, block } = await week();
    await withActor(user, (tx) => transitionTask(tx, task.id, 1, "completed"));
    const items = await calendar(user);
    expect(items.find((item) => item.kind === "deadline")).toMatchObject({ completed: true, version: 2 });
    expect(items.some((item) => item.kind === "block")).toBe(false);
    await admin`update app.time_blocks set placement = 'displaced' where id = ${block.id}`;
    await withActor(user, (tx) => transitionTask(tx, task.id, 2, "todo"));
    expect((await calendar(user)).some((item) => item.kind === "block")).toBe(false);
  });

  it("ngày tính theo hồ sơ; mục qua nửa đêm hiện ở cả hai ngày, chạm ranh giới thì không", async () => {
    const user = await newUser();
    const night = await withActor(user, async (tx) => {
      await createEvent(tx, { title: "sát", kind: "other", ...span("2030-01-08 23:00", "2030-01-09 00:00") });
      const task = await createTask(tx, { title: "x", due: { date: "2030-01-09", time: "00:00" } });
      const free = await createTask(tx, { title: "đêm" });
      const block = await createBlock(tx, { taskId: free.id, ...span("2030-01-09 23:00", "2030-01-10 02:00") });
      // Trùng ở phần nằm ngoài ngày đang xem.
      await createEvent(tx, { title: "sớm", kind: "other", ...span("2030-01-10 01:00", "2030-01-10 03:00") });
      return { task: `task:${task.id}:due`, block: `block:${block.id}` };
    });
    const day9 = await calendar(user, "from=2030-01-09&to=2030-01-09");
    expect(keys(day9)).toEqual([night.task, night.block]);
    const day10 = await calendar(user, "from=2030-01-10&to=2030-01-10");
    expect(day10.map((item) => item.title)).toEqual(["đêm", "sớm"]);
    // Mục và cảnh báo giống nhau dù xem từ ngày nào, và giống /time-blocks.
    expect(day10[0]).toEqual(day9[1]);
    const [listed] = await withActor(user, (tx) => listBlocks(tx, { from: "2030-01-09", to: "2030-01-09" }));
    expect([listed.conflict, day9[1].conflict]).toEqual(["OVERLAP", "OVERLAP"]);
    await admin`update app.profiles set timezone = 'America/New_York' where id = ${user}`;
    // 00:00 ngày 9 ở Việt Nam là trưa ngày 8 ở New York.
    expect(keys(await calendar(user, "from=2030-01-09&to=2030-01-09")).includes(night.task)).toBe(false);
  });

  it("trùng ở phần trước khoảng đang xem vẫn được báo; hạn đúng nửa đêm thuộc về ngày sau", async () => {
    const user = await newUser();
    await withActor(user, async (tx) => {
      const task = await createTask(tx, { title: "x" });
      await createBlock(tx, { taskId: task.id, ...span("2030-01-09 23:00", "2030-01-10 02:00") });
      await createEvent(tx, { title: "muộn", kind: "other", ...on9("22:00", "23:30") });
      await createTask(tx, { title: "nửa đêm", due: { date: "2030-01-10", time: "00:00" } });
    });
    const day10 = await calendar(user, "from=2030-01-10&to=2030-01-10");
    expect(day10.map((item) => [item.title, item.conflict])).toEqual([["x", "OVERLAP"], ["nửa đêm", null]]);
    expect((await calendar(user, "from=2030-01-09&to=2030-01-09")).map((item) => item.title)).toEqual(["muộn", "x"]);
  });

  it("chỉ thấy dữ liệu của mình; đọc không ghi gì", async () => {
    const { user } = await week();
    const other = await newUser();
    const state = () => admin`select * from app.user_state where user_id = ${user}`;
    const before = [...(await state())];
    expect(await calendar(other)).toEqual([]);
    await calendar(user);
    expect([...(await state())]).toEqual(before);
  });

  it.each([
    ["from=2030-01-01&to=2030-04-01", "to", "Mỗi lần xem tối đa 90 ngày."], // 91 ngày
    ["from=2030-01-02&to=2030-01-01", "to", "Ngày cuối phải từ ngày đầu trở đi."],
    ["from=2030-01-01&to=2030-01-02&kinds=party", "kinds.0", "Chọn loại mục trên lịch."],
    ["from=2030-01-01&to=2030-01-02&subjectIds=abc", "subjectIds.0", "Chọn môn học."],
    ["from=2030-01-01&to=2030-01-02&tz=UTC", "_", expect.stringContaining('"tz"')],
  ])("?%s → 422 ở %s", async (query, field, message) => {
    expect(await call(await newUser(), query)).toMatchObject({ status: 422, error: { details: { fields: { [field]: [message] } } } });
  });

  it("nhận đúng 90 ngày", async () => {
    expect(await calendar(await newUser(), "from=2030-01-01&to=2030-03-31")).toEqual([]);
  });
});

describe("đọc tại một thời điểm", () => {
  it("snapshot: các câu đọc thấy cùng một thời điểm và không ghi được", async () => {
    const user = await newUser();
    const count = async (tx: Tx) => (await tx`select 1 from app.tasks`).length;
    const read = (snapshot: boolean) => withActor(user, async (tx) => {
      const before = await count(tx);
      await withActor(user, (other) => createTask(other, { title: "chen vào" }));
      return (await count(tx)) - before;
    }, { snapshot });
    expect(await read(true)).toBe(0);
    expect(await read(false)).toBe(1);
    await expect(withActor(user, (tx) => createTask(tx, { title: "x" }), { snapshot: true })).rejects.toMatchObject({ code: "25006" });
  });

  it("route truyền snapshot xuống, và /calendar dùng nó", async () => {
    const user = await newUser();
    const mode = async (snapshot?: boolean) => {
      const get = route({ snapshot, run: ({ tx }) => tx`select current_setting('transaction_isolation') as level` });
      const response = await actor.run(user, () => get(new Request("http://studyos.test/x"), { params: undefined }));
      return (await response.json()).data[0].level;
    };
    expect([await mode(), await mode(true)]).toEqual(["read committed", "repeatable read"]);
    await calendar(user);
    expect(vi.mocked(withActor).mock.lastCall?.[2]).toEqual({ snapshot: true });
  });
});
