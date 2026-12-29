import { afterAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/dashboard/route";
import { createSubject, subjectsOverview } from "@/modules/academic/service";
import { createEvent } from "@/modules/calendar/event-service";
import { createSeries } from "@/modules/calendar/series-service";
import { createBlock } from "@/modules/calendar/service";
import { type DashboardDTO, getDashboard } from "@/modules/dashboard/service";
import { updateProfile } from "@/modules/identity/service";
import { createTask, deleteTask, transitionTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { cleanup, createUser } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
vi.mock("@/shared/db/client", { spy: true });
afterAll(cleanup);

const newUser = async () => (await createUser()).id;
/** Thứ Tư 09/01/2030, 12:00 ở Việt Nam. Tuần từ thứ Hai 07/01 đến Chủ nhật 13/01. */
const NOON = Temporal.Instant.from("2030-01-09T05:00:00Z");
const read = (user: string, now = NOON) => withActor(user, (tx) => getDashboard(tx, now), { snapshot: true });
const add = (user: string, date?: string, time?: string) =>
  withActor(user, (tx) => createTask(tx, { title: `${date} ${time}`, due: date ? { date, time } : undefined }));
const finish = (user: string, id: string, to: "completed" | "todo" = "completed", version = 1) =>
  withActor(user, (tx) => transitionTask(tx, id, version, to));
const profile = (user: string, version: number, input: object) => withActor(user, (tx) => updateProfile(tx, version, input));

describe("dashboard", () => {
  it("tài khoản mới: mọi số là 0, tỉ lệ tuần là null", async () => {
    expect(await read(await newUser())).toEqual({
      today: { done: 0, total: 0 }, upcomingDeadlines: [], upcomingCount: 0, overdueCount: 0,
      week: { done: 0, total: 0, rate: null }, schedule: [],
      days: ["07", "08", "09", "10", "11", "12", "13"].map((day) => ({ date: `2030-01-${day}`, classMin: 0, blockMin: 0, studiedMin: 0 })), exams: [], subjects: [],
    });
  });

  it("ba task hôm nay, một xong → 1/3; xong thêm hay mở lại thì số đổi ngay; task không hạn và đã xóa không tính", async () => {
    const user = await newUser();
    const tasks = [await add(user, "2030-01-09"), await add(user, "2030-01-09", "00:00"), await add(user, "2030-01-09", "08:00")];
    await add(user, "2030-01-08");
    await add(user, "2030-01-10", "00:00");
    await finish(user, (await add(user)).id);
    const gone = await add(user, "2030-01-09");
    await withActor(user, (tx) => deleteTask(tx, gone.id, 1));
    await finish(user, tasks[0].id);
    expect((await read(user)).today).toEqual({ done: 1, total: 3 });
    await finish(user, tasks[1].id);
    expect(await read(user)).toMatchObject({ today: { done: 2, total: 3 }, week: { done: 2, total: 5, rate: 0.4 } });
    await finish(user, tasks[1].id, "todo", 2);
    expect((await read(user)).today).toEqual({ done: 1, total: 3 });
  });

  it("tuần theo ngày đầu tuần trong hồ sơ; có task mà chưa xong thì tỉ lệ là 0, không phải null", async () => {
    const user = await newUser();
    for (const date of ["2030-01-06", "2030-01-07", "2030-01-13", "2030-01-14"]) await add(user, date);
    expect((await read(user)).week).toEqual({ done: 0, total: 2, rate: 0 });
    await finish(user, (await add(user, "2030-01-12")).id);
    expect((await read(user)).week).toEqual({ done: 1, total: 3, rate: 1 / 3 });
    await profile(user, 1, { weekStart: 0 }); // Chủ nhật 06/01 đến thứ Bảy 12/01
    expect((await read(user)).week).toEqual({ done: 1, total: 3, rate: 1 / 3 });
    await profile(user, 2, { weekStart: 4 }); // thứ Năm 03/01 đến thứ Tư 09/01
    expect((await read(user)).week).toEqual({ done: 0, total: 2, rate: 0 });
  });

  it("quá hạn tính đến đúng lúc này; sắp đến hạn là 7 ngày tới, liệt kê 5 task gần nhất nhưng đếm đủ", async () => {
    const user = await newUser();
    await add(user, "2030-01-09", "11:59");
    await add(user, "2020-01-01");
    await finish(user, (await add(user, "2030-01-01")).id);
    await finish(user, (await add(user, "2030-01-10", "01:00")).id);
    const soon = [await add(user, "2030-01-16"), await add(user, "2030-01-09", "12:00")]; // cuối ngày thứ 7, và đúng lúc này
    await add(user, "2030-01-17", "00:00");
    for (const hour of ["01", "02", "03", "04"]) soon.push(await add(user, "2030-01-11", `${hour}:00`));
    const { overdueCount, upcomingCount, upcomingDeadlines } = await read(user);
    expect({ overdueCount, upcomingCount }).toEqual({ overdueCount: 2, upcomingCount: 6 });
    expect(upcomingDeadlines).toEqual(soon.slice(1));
  });

  it("đổi múi giờ trong hồ sơ làm đổi hôm nay", async () => {
    const user = await newUser();
    await add(user, "2030-01-09", "06:00"); // 23:00Z ngày 8
    const early = Temporal.Instant.from("2030-01-08T22:00:00Z"); // 05:00 ngày 9 ở Việt Nam, 22:00 ngày 8 ở London
    expect((await read(user, early)).today.total).toBe(1);
    await profile(user, 1, { timezone: "Europe/London" });
    expect((await read(user, early)).today.total).toBe(1); // 23:00 ngày 8 ở London
    await profile(user, 2, { timezone: "Asia/Tokyo" });
    expect((await read(user, early)).today.total).toBe(1); // 08:00 ngày 9 ở Tokyo
    expect((await read(user, Temporal.Instant.from("2030-01-08T14:00:00Z"))).today.total).toBe(0); // vẫn là ngày 8 ở Tokyo
    await profile(user, 3, { timezone: "America/New_York" });
    expect((await read(user, Temporal.Instant.from("2030-01-08T14:00:00Z"))).today.total).toBe(1); // 18:00 ngày 8
  });

  it("lịch hôm nay có sự kiện, buổi học và phiên, xếp theo giờ, không có hạn chót", async () => {
    const user = await newUser();
    await withActor(user, async (tx: Tx) => {
      const on9 = (start: string, end: string) => ({ start: { date: "2030-01-09", time: start }, end: { date: "2030-01-09", time: end } });
      const task = await createTask(tx, { title: "Làm bài", due: { date: "2030-01-09" } });
      await createBlock(tx, { taskId: task.id, ...on9("19:00", "20:00") });
      await createEvent(tx, { title: "Thi", kind: "exam", ...on9("13:00", "15:00") });
      await createSeries(tx, { title: "Toán", kind: "class", sessions: [3, 4].map((weekday) => (
        { weekday, localStart: "07:00", localEnd: "09:00", startDate: "2030-01-01", endDate: "2030-02-01", intervalWeeks: 1 })) });
    });
    expect((await read(user)).schedule.map((item) => [item.kind, item.title])).toEqual([["class", "Toán"], ["exam", "Thi"], ["block", "Làm bài"]]);
  });

  it("giờ theo ngày: phiên qua nửa đêm chia cho hai ngày, phiên ngoài tuần và sự kiện khác không tính", async () => {
    const user = await newUser();
    await withActor(user, async (tx: Tx) => {
      const span = (from: string, start: string, to: string, end: string) => ({ start: { date: from, time: start }, end: { date: to, time: end } });
      const task = await createTask(tx, { title: "Làm bài" });
      await createBlock(tx, { taskId: task.id, ...span("2030-01-11", "23:00", "2030-01-12", "00:30") });
      await createBlock(tx, { taskId: task.id, ...span("2030-01-13", "23:00", "2030-01-14", "01:00") });
      await createEvent(tx, { title: "Đi chơi", kind: "other", ...span("2030-01-09", "13:00", "2030-01-09", "15:00") });
      await createSeries(tx, { title: "Toán", kind: "class", sessions: [
        { weekday: 3, localStart: "07:00", localEnd: "09:00", startDate: "2030-01-01", endDate: "2030-02-01", intervalWeeks: 1 }] });
    });
    const { days, schedule } = await read(user);
    expect(days.map(({ classMin, blockMin }) => [classMin, blockMin])).toEqual([[0, 0], [0, 0], [120, 0], [0, 0], [0, 60], [0, 30], [0, 60]]);
    expect(schedule.map(({ title }) => title)).toEqual(["Toán", "Đi chơi"]);
  });

  it("ba kỳ thi gần nhất chưa kết thúc; task theo môn không tính task đã xóa", async () => {
    const user = await newUser();
    const id = await withActor(user, async (tx: Tx) => {
      for (const [day, title] of [["08", "Đã qua"], ["20", "Ba"], ["09", "Một"], ["15", "Hai"], ["25", "Bốn"]])
        await createEvent(tx, { title: title!, kind: "exam", start: { date: `2030-01-${day}`, time: "11:00" }, end: { date: `2030-01-${day}`, time: "13:00" } });
      const subject = await createSubject(tx, { name: "Toán", color: "courses", newSemester: { name: "Học kỳ 1" } });
      const [done, , gone] = [await createTask(tx, { title: "a", subjectId: subject.id }), await createTask(tx, { title: "b", subjectId: subject.id }), await createTask(tx, { title: "c", subjectId: subject.id })];
      await transitionTask(tx, done.id, 1, "completed");
      await deleteTask(tx, gone.id, 1);
      return subject.id;
    });
    const { exams, subjects } = await read(user);
    expect(exams.map(({ title }) => title)).toEqual(["Một", "Hai", "Ba"]);
    expect(subjects).toEqual([{ subjectId: id, done: 1, total: 2 }]);
  });

  it("thẻ môn học: tiến độ, buổi học và kỳ thi gần nhất trong hai tuần, không kể buổi đang diễn ra", async () => {
    const user = await newUser();
    const [math, empty, later] = await withActor(user, async (tx: Tx) => {
      const { id, semesterId } = await createSubject(tx, { name: "Toán", color: "courses", newSemester: { name: "Học kỳ 1" } });
      const none = await createSubject(tx, { name: "Lý", color: "tasks", semesterId }), far = await createSubject(tx, { name: "Hóa", color: "tasks", semesterId });
      await createSeries(tx, { title: "Toán", kind: "class", subjectId: id, sessions: [3, 5].map((weekday) => (
        { weekday, localStart: "11:00", localEnd: "13:00", startDate: "2030-01-01", endDate: "2030-02-01", intervalWeeks: 1, location: "A2" })) });
      for (const [day, title, subjectId] of [["20", "Cuối kỳ", id], ["12", "Giữa kỳ", id], ["30", "Xa", far.id]])
        await createEvent(tx, { title: title!, kind: "exam", subjectId, start: { date: `2030-01-${day}`, time: "08:00" }, end: { date: `2030-01-${day}`, time: "09:00" } });
      await transitionTask(tx, (await createTask(tx, { title: "a", subjectId: id })).id, 1, "completed");
      return [id, none.id, far.id];
    });
    const found = await withActor(user, (tx) => subjectsOverview(tx, NOON), { snapshot: true });
    expect(found).toEqual([{ subjectId: math, done: 1, total: 1, nextClass: { startAt: "2030-01-11T04:00:00.000Z", location: "A2" }, nextExam: { startAt: "2030-01-12T01:00:00.000Z", title: "Giữa kỳ" } }]);
    expect(found.some(({ subjectId }) => subjectId === empty || subjectId === later)).toBe(false);
    expect(await withActor(await newUser(), (tx) => subjectsOverview(tx, NOON), { snapshot: true })).toEqual([]);
  });

  it("route: chỉ dữ liệu của mình, giờ hiện tại của database, đọc tại một thời điểm; tham số lạ → 422", async () => {
    const [user, other] = [await newUser(), await newUser()];
    await add(user, "2020-01-01");
    const get = async (id: string, query = ""): Promise<{ data: DashboardDTO; error?: { code: string } }> =>
      (await actor.run(id, () => GET(new Request(`http://studyos.test/api/v1/dashboard${query}`), { params: undefined }))).json();
    expect((await get(user)).data.overdueCount).toBe(1);
    expect(vi.mocked(withActor).mock.lastCall?.[2]).toEqual({ snapshot: true });
    expect((await get(other)).data.overdueCount).toBe(0);
    expect((await get(user, "?day=1")).error?.code).toBe("VALIDATION");
  });
});
