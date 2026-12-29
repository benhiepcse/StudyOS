import { afterAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/insights/route";
import { createSubject, deleteSubject, updateSubject } from "@/modules/academic/service";
import { createBlock } from "@/modules/calendar/service";
import { getDashboard } from "@/modules/dashboard/service";
import { addManualFocus, startFocus } from "@/modules/focus/service";
import { createHubTask, moveHubTask, setPart } from "@/modules/hub-tasks/service";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import { updateProfile } from "@/modules/identity/service";
import { insightsQuery } from "@/modules/insights/schema";
import { getInsights, type InsightsDTO } from "@/modules/insights/service";
import { createTask, deleteTask, transitionTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { admin, cleanup, createProfiles } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
vi.mock("@/shared/db/client", { spy: true });
afterAll(cleanup);

/** Thứ Tư 06/03/2024, 12:00 ở Việt Nam. Tuần từ thứ Hai 04/03 đến Chủ nhật 10/03. */
const NOON = Temporal.Instant.from("2024-03-06T05:00:00Z");
const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);
const newUser = async (timezone?: string) => {
  const [user] = await createProfiles(["An"]);
  if (timezone) await as(user, (tx) => updateProfile(tx, 1, { timezone }));
  return user;
};
const read = (user: string, query: object = {}, now = NOON): Promise<InsightsDTO> => withActor(user, (tx) => getInsights(tx, insightsQuery.parse(query), now), { snapshot: true });
const studied = (user: string, date: string, time: string, minutes: number, link = {}) => as(user, (tx) => addManualFocus(tx, { date, time, minutes, ...link }));
const perDay = ({ days }: InsightsDTO) => days.map(({ studiedMin }) => studiedMin);
/** Một task có hạn, xong lúc `doneAt` nếu có. */
async function due(user: string, date: string, time: string, doneAt?: string) {
  const task = await as(user, (tx) => createTask(tx, { title: "Việc", due: { date, time } }));
  if (doneAt) {
    await as(user, (tx) => transitionTask(tx, task.id, 1, "completed"));
    await admin`update app.tasks set completed_at = ${doneAt} where id = ${task.id}`;
  }
  return task;
}

describe("giờ học thật", () => {
  it("tài khoản mới: mọi số là 0, tỉ lệ là null chứ không phải 0", async () => {
    const found = await read(await newUser());
    expect(found).toMatchObject({
      period: "week", from: "2024-03-04", to: "2024-03-10", today: "2024-03-06", running: true, studiedMin: 0, previous: { studiedMin: 0, days: 3 }, subjects: [],
      due: { total: 0, done: 0, onTime: 0, doneRate: null, onTimeRate: null }, backlog: { under3: 0, upTo7: 0, over7: 0 },
    });
    expect(found.days).toHaveLength(7);
  });

  it("phiên 23:30–00:30 chia 30 và 30, kể cả khi qua ranh giới tuần", async () => {
    const user = await newUser();
    await studied(user, "2024-03-05", "23:30", 60);
    await studied(user, "2024-03-03", "23:30", 60);
    expect(perDay(await read(user))).toEqual([30, 30, 30, 0, 0, 0, 0]);
    expect((await read(user, { date: "2024-03-03" })).days.at(-1)!.studiedMin).toBe(30);
    expect((await read(user, { period: "day", date: "2024-03-05" })).studiedMin).toBe(30);
  });

  it("ngày đổi giờ mùa dài 23 và 25 giờ vẫn đủ từng phút", async () => {
    const user = await newUser("America/New_York");
    // 10/03/2024 dài 23 giờ: 01:30 cộng 60 phút là 03:30. 03/11/2024 dài 25 giờ.
    await studied(user, "2024-03-10", "01:30", 60);
    await studied(user, "2024-03-10", "23:00", 120);
    await studied(user, "2024-11-03", "00:30", 720);
    await studied(user, "2024-11-03", "12:30", 700);
    const later = Temporal.Instant.from("2024-12-01T12:00:00Z");
    const spring = await read(user, { date: "2024-03-10" }, later), fall = await read(user, { date: "2024-11-03" }, later);
    expect(perDay(spring).at(-1)).toBe(120);
    expect(perDay(await read(user, { date: "2024-03-11" }, later))[0]).toBe(60);
    // 00:30 cộng 12 giờ là 11:30 theo đồng hồ, vì giờ 01 lặp lại. Phiên sau 12:30 đến 00:10 hôm sau.
    expect(perDay(fall).at(-1)).toBe(720 + 690);
    expect(perDay(await read(user, { date: "2024-11-04" }, later))[0]).toBe(10);
  });

  it("chỉ phiên đã xong; phiên đang chạy, đã xóa và giờ nghỉ không tính; giây lẻ cộng lại rồi mới làm tròn", async () => {
    const user = await newUser();
    await studied(user, "2024-03-05", "08:00", 30);
    const gone = await studied(user, "2024-03-05", "09:00", 30);
    await admin`update app.focus_segments set deleted_at = now() where session_id = ${gone.id}`;
    await admin`update app.focus_sessions set deleted_at = now() where id = ${gone.id}`;
    const open = await as(user, (tx) => startFocus(tx, { mode: "stopwatch" }));
    await admin`update app.focus_segments set start_at = '2024-03-05T03:00:00Z', end_at = '2024-03-05T04:00:00Z' where session_id = ${open.id}`;
    await admin`update app.focus_sessions set state = 'paused' where id = ${open.id}`;
    const parts = await studied(user, "2024-03-05", "13:00", 1);
    await admin`update app.focus_segments set end_at = start_at + interval '40 seconds' where session_id = ${parts.id}`;
    await admin`insert into app.focus_segments (session_id, user_id, kind, start_at, end_at) values
      (${parts.id}, ${user}, 'break', '2024-03-05T06:05:00Z', '2024-03-05T06:10:00Z'), (${parts.id}, ${user}, 'focus', '2024-03-05T06:10:00Z', '2024-03-05T06:10:40Z')`;
    expect((await read(user)).studiedMin).toBe(31);
  });

  it("theo môn: môn của task hay môn chọn thẳng, môn đã lưu trữ vẫn tính, task đã xóa vẫn thuộc môn, môn đã xóa về nhóm không môn", async () => {
    const user = await newUser();
    const [math, old, lost] = await as(user, async (tx) => {
      const first = await createSubject(tx, { name: "Toán", color: "courses", newSemester: { name: "Học kỳ 1" } });
      const rest = [await createSubject(tx, { name: "Lý", color: "tasks", semesterId: first.semesterId }), await createSubject(tx, { name: "Hóa", color: "tasks", semesterId: first.semesterId })];
      return [first, ...rest];
    });
    const task = await as(user, (tx) => createTask(tx, { title: "Bài", subjectId: math.id }));
    await studied(user, "2024-03-04", "08:00", 30, { taskId: task.id });
    await studied(user, "2024-03-04", "09:00", 20, { subjectId: math.id });
    await studied(user, "2024-03-04", "10:00", 40, { subjectId: old.id });
    await studied(user, "2024-03-04", "11:00", 15, { subjectId: lost.id });
    await studied(user, "2024-03-04", "12:00", 5);
    await as(user, (tx) => updateSubject(tx, old.id, old.version, { archived: true }));
    await as(user, (tx) => deleteSubject(tx, lost.id, lost.version));
    const current = await as(user, (tx) => tx`select version::int as version from app.tasks where id = ${task.id}`);
    await as(user, (tx) => deleteTask(tx, task.id, current[0].version));
    expect((await read(user)).subjects).toEqual([
      { id: math.id, name: "Toán", color: "courses", studiedMin: 50 }, { id: old.id, name: "Lý", color: "tasks", studiedMin: 40 }, { id: null, name: null, color: null, studiedMin: 20 },
    ]);
  });

  it("giờ đã xếp theo ngày, và Tổng quan có cùng số giờ học thật", async () => {
    const user = await newUser(), task = await as(user, (tx) => createTask(tx, { title: "Bài" }));
    await as(user, (tx) => createBlock(tx, { taskId: task.id, start: { date: "2024-03-05", time: "23:00" }, end: { date: "2024-03-06", time: "00:30" } }));
    await studied(user, "2024-03-05", "23:10", 60);
    const { days } = await read(user);
    expect(days.slice(1, 3)).toEqual([{ date: "2024-03-05", studiedMin: 50, classMin: 0, blockMin: 60 }, { date: "2024-03-06", studiedMin: 10, classMin: 0, blockMin: 30 }]);
    expect((await withActor(user, (tx) => getDashboard(tx, NOON), { snapshot: true })).days).toEqual(days);
  });
});

describe("so với kỳ trước", () => {
  it("tuần đang diễn ra so với cùng số ngày của tuần trước; tuần đã qua so với cả tuần", async () => {
    const user = await newUser();
    await studied(user, "2024-02-28", "23:30", 60); // thứ Tư: 30 phút trong ba ngày đầu, 30 phút sang thứ Năm
    await studied(user, "2024-03-02", "08:00", 100);
    await studied(user, "2024-03-05", "08:00", 80);
    expect(await read(user)).toMatchObject({ studiedMin: 80, previous: { studiedMin: 30, days: 3 } });
    const nextWeek = Temporal.Instant.from("2024-03-11T05:00:00Z");
    expect(await read(user, { date: "2024-03-06" }, nextWeek)).toMatchObject({ running: false, previous: { studiedMin: 160, days: 7 } });
    expect(await read(user, {}, nextWeek)).toMatchObject({ from: "2024-03-11", previous: { studiedMin: 0, days: 1 } });
  });

  it("theo ngày thì so với hôm trước; đầu tuần theo hồ sơ; kỳ chưa bắt đầu → 422", async () => {
    const user = await newUser();
    await studied(user, "2024-03-05", "08:00", 45);
    await studied(user, "2024-03-06", "08:00", 20);
    expect(await read(user, { period: "day" })).toMatchObject({ from: "2024-03-06", to: "2024-03-06", studiedMin: 20, previous: { studiedMin: 45, days: 1 } });
    await as(user, (tx) => updateProfile(tx, 1, { weekStart: 0 }));
    expect(await read(user)).toMatchObject({ from: "2024-03-03", to: "2024-03-09", previous: { days: 4 } });
    await expect(read(user, { period: "day", date: "2024-03-07" })).rejects.toMatchObject({ status: 422 });
    expect(await read(user, { date: "2024-03-09" })).toMatchObject({ from: "2024-03-03" }); // vẫn là tuần này
  });
});

describe("task đến hạn và tồn đọng", () => {
  it("2 trên 4 đúng hạn là 50%; xong muộn vẫn là xong; đúng giờ hạn là đúng hạn; đã xóa và ngoài kỳ không tính", async () => {
    const user = await newUser();
    await due(user, "2024-03-04", "09:00", "2024-03-04T02:00:00Z"); // đúng 09:00
    await due(user, "2024-03-04", "00:00", "2024-03-01T00:00:00Z");
    await due(user, "2024-03-05", "09:00", "2024-03-05T02:00:01Z");
    await due(user, "2024-03-10", "23:59");
    await due(user, "2024-03-11", "00:00");
    await due(user, "2024-03-03", "23:59", "2024-03-01T00:00:00Z");
    const gone = await due(user, "2024-03-05", "10:00");
    await as(user, (tx) => deleteTask(tx, gone.id, 1));
    expect((await read(user)).due).toEqual({ total: 4, done: 3, onTime: 2, doneRate: 0.75, onTimeRate: 0.5 });
    expect((await read(user, { period: "day", date: "2024-03-06" })).due).toEqual({ total: 0, done: 0, onTime: 0, doneRate: null, onTimeRate: null });
  });

  it("tồn đọng lúc này chia ba nhóm; lúc hết một kỳ đã qua thì việc xong sau đó vẫn là tồn đọng", async () => {
    const user = await newUser();
    await due(user, "2024-03-06", "11:59");
    await due(user, "2024-03-03", "12:01");
    await due(user, "2024-03-03", "12:00"); // đúng 3 ngày
    await due(user, "2024-02-28", "12:00"); // đúng 7 ngày
    await due(user, "2024-02-28", "11:59");
    await due(user, "2024-03-06", "12:00"); // vừa tới hạn
    await due(user, "2024-02-20", "09:00", "2024-03-05T00:00:00Z"); // xong trong tuần này
    expect((await read(user)).backlog).toEqual({ under3: 2, upTo7: 2, over7: 1 });
    // Hết 03/03: hai việc của ngày 3, hai việc của 28/02 trễ hơn 4 ngày, và việc của 20/02 khi đó chưa xong.
    expect((await read(user, { date: "2024-03-03" })).backlog).toEqual({ under3: 2, upTo7: 2, over7: 1 });
  });

  it("task nhóm: chỉ phần của mình, xong lúc nào lấy trong nhật ký, rời nhóm thì không còn", async () => {
    const [an, binh] = await createProfiles(["An", "Bình"]);
    const hub = await as(an, async (tx) => (await createHub(tx, { name: "Nhóm", color: "hub" })).id);
    const { code } = await withCode(an, hub, await as(an, (tx) => createInvite(tx, hub, 7)));
    await as(binh, (tx) => joinHub(tx, code!));
    const make = (time: string, users: string[]) => as(an, (tx) => createHubTask(tx, hub, { title: "Việc nhóm", due: { date: "2024-03-05", time }, assignees: users.map((userId) => ({ userId, isPrimary: false })) }));
    const [both, late, mine] = [await make("09:00", [an, binh]), await make("10:00", [binh]), await make("11:00", [an])];
    await as(binh, (tx) => setPart(tx, both.id, true));
    await as(binh, (tx) => moveHubTask(tx, late.id, { status: "done" }));
    const log = (task: string, at: string) => admin`update app.activity_logs set created_at = ${at} where resource_id = ${task} and actor_id = ${binh}`;
    await log(both.id, "2024-03-05T01:00:00Z");
    await log(late.id, "2024-03-05T05:00:00Z");
    expect((await read(binh)).due).toEqual({ total: 2, done: 2, onTime: 1, doneRate: 1, onTimeRate: 0.5 });
    expect((await read(an)).due).toMatchObject({ total: 2, done: 0 });
    expect((await read(an)).backlog).toEqual({ under3: 2, upTo7: 0, over7: 0 });
    expect(mine.id).toBeTruthy();
    await as(binh, (tx) => leaveHub(tx, hub));
    expect((await read(binh)).due.total).toBe(0);
  });
});

it("route: chỉ dữ liệu của mình, đọc tại một thời điểm; tham số lạ hay sai → 422", async () => {
  const [user, other] = await createProfiles(["An", "Bình"]);
  await studied(user, "2024-03-05", "08:00", 30);
  const get = async (id: string, query = "") => (await actor.run(id, () => GET(new Request(`http://studyos.test/api/v1/insights${query}`), { params: undefined }))).json();
  expect((await get(user, "?date=2024-03-05")).data.studiedMin).toBe(30);
  expect(vi.mocked(withActor).mock.lastCall?.[2]).toEqual({ snapshot: true });
  expect((await get(other, "?date=2024-03-05")).data.studiedMin).toBe(0);
  for (const query of ["?period=month", "?date=2024-02-30", "?user=1", "?date=2099-01-01"]) expect((await get(user, query)).error?.code, query).toBe("VALIDATION");
});
