import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as action from "@/app/api/v1/focus/sessions/[id]/action/route";
import * as one from "@/app/api/v1/focus/sessions/[id]/route";
import * as sessions from "@/app/api/v1/focus/sessions/route";
import * as current from "@/app/api/v1/focus/current/route";
import * as manual from "@/app/api/v1/focus/manual/route";
import { createSubject } from "@/modules/academic/service";
import type { FocusDTO } from "@/modules/focus/domain";
import { createHubTask, deleteHubTask, updateHubTask } from "@/modules/hub-tasks/service";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import { createTask, deleteTask, getTask, updateTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { caller, CONFLICT, failure, invalidAt, NOT_FOUND, revisions } from "./caller";
import { admin, cleanup, createProfiles, queued } from "./helpers";

const actor = await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  return new AsyncLocalStorage<string>();
});
vi.mock("@/shared/auth/session", () => ({ getUserId: async () => actor.getStore() ?? null }));
afterAll(cleanup);

const { call, ok } = caller(actor, {
  "/focus/current": current, "/focus/manual": manual, "/focus/sessions": sessions, "/focus/sessions/:id": one, "/focus/sessions/:id/action": action,
});
const NOT_NOW = failure(409, "INVALID_TRANSITION"), RUNNING = failure(409, "FOCUS_RUNNING"), OVERLAP = failure(409, "FOCUS_OVERLAP");
const start = (user: string, body: object = { mode: "stopwatch" }): Promise<FocusDTO> => ok(user, "POST", "/focus/sessions", body);
const now = (user: string): Promise<FocusDTO | null> => ok(user, "GET", "/focus/current");
const act = ({ id, version }: FocusDTO, name: string, user: string) => call(user, "POST", `/focus/sessions/${id}/action`, { action: name }, { version });
const done = async (session: FocusDTO, name: string, user: string): Promise<FocusDTO> => {
  const { status, data } = await act(session, name, user);
  expect(status, name).toBe(200);
  return data;
};
const edit = ({ id, version }: FocusDTO, body: object, user: string) => call(user, "PATCH", `/focus/sessions/${id}`, body, { version });
const drop = ({ id, version }: FocusDTO, user: string) => call(user, "DELETE", `/focus/sessions/${id}`, undefined, { version });
const write = (user: string, body: object) => call(user, "POST", "/focus/manual", { date: "2024-03-04", time: "08:00", minutes: 30, ...body });

/** Cho thời gian trôi: lùi mọi đoạn của người này, đoạn sớm trước để không lúc nào chồng nhau. */
async function pass(user: string, minutes: number) {
  for (const { id } of await admin`select id from app.focus_segments where user_id = ${user} and deleted_at is null order by start_at`) {
    await admin`update app.focus_segments set start_at = start_at - ${minutes} * interval '1 minute', end_at = end_at - ${minutes} * interval '1 minute' where id = ${id}`;
  }
}
const minutesOf = ({ focusSec }: FocusDTO) => Math.floor(focusSec / 60);
const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);
const taskOf = (user: string, estimatedMin?: number) => as(user, (tx) => createTask(tx, { title: "Bài tập", estimatedMin }));
const leftOf = async (user: string, id: string) => (await as(user, (tx) => getTask(tx, id))).remainingMin;
const newUser = async () => (await createProfiles(["An"]))[0];

async function hubOf(first: string, ...others: string[]) {
  const [id, invite] = await as(first, async (tx) => {
    const hub = await createHub(tx, { name: "Nhóm", color: "hub" });
    return [hub.id, await createInvite(tx, hub.id, 7)] as const;
  });
  const { code } = await withCode(first, id, invite);
  for (const other of others) await as(other, (tx) => joinHub(tx, code!));
  return id;
}

describe("đồng hồ", () => {
  it("học 10, dừng 2, học 5 là 15 phút; trừ đúng 15 vào task, không đánh dấu task xong", async () => {
    const user = await newUser(), task = await taskOf(user, 60);
    let session = await start(user, { mode: "stopwatch", taskId: task.id });
    expect(session).toMatchObject({ state: "running", phase: "focus", taskId: task.id, title: "Bài tập", focusSec: 0, phaseEndsAt: null, version: 1 });
    await pass(user, 10);
    session = await done(session, "pause", user);
    expect(session).toMatchObject({ state: "paused", stoppedBy: null });
    await pass(user, 2);
    session = await done(session, "resume", user);
    await pass(user, 5);
    const before = await revisions(user);
    session = await done(session, "finish", user);
    expect([minutesOf(session), session.appliedMin, session.state, session.segments.length]).toEqual([15, 15, "done", 2]);
    const saved = await as(user, (tx) => getTask(tx, task.id));
    expect([saved.remainingMin, saved.status, saved.version]).toEqual([45, "todo", task.version + 1]);
    const after = await revisions(user);
    expect([after.plan, after.sync > before.sync]).toEqual([before.plan + 1, true]);
    expect(await now(user)).toBeNull();
    expect(await act(session, "pause", user)).toMatchObject(NOT_NOW);
  });

  it("máy ngủ qua đích: đọc ra 25 phút mà không ghi gì; kết thúc cũng là 25 phút", async () => {
    const user = await newUser(), task = await taskOf(user, 100);
    const session = await start(user, { mode: "countdown", targetMin: 25, taskId: task.id });
    expect(session).toMatchObject({ leftSec: 1500, targetSec: 1500 });
    expect(Date.parse(session.phaseEndsAt!) - Date.parse(session.startedAt)).toBe(1_500_000);
    await pass(user, 600);
    const revs = await revisions(user), raw = () => admin`select s.version, s.state, g.end_at from app.focus_sessions s join app.focus_segments g on g.session_id = s.id where s.id = ${session.id}`;
    const seen = (await now(user))!;
    expect(seen).toMatchObject({ state: "paused", stoppedBy: "target", focusSec: 1500, leftSec: 0, version: 1 });
    expect(Date.parse(seen.segments[0].endAt!) - Date.parse(seen.startedAt)).toBe(1_500_000);
    expect([...(await raw())]).toEqual([{ version: "1", state: "running", end_at: null }]);
    expect(await revisions(user)).toEqual(revs);
    expect(await act(seen, "resume", user)).toMatchObject(NOT_NOW);
    expect(await done(seen, "finish", user)).toMatchObject({ focusSec: 1500, appliedMin: 25, endedAt: seen.segments[0].endAt });
    expect(await leftOf(user, task.id)).toBe(75);
  });

  it("Pomodoro lấy số phút trong Cài đặt; để qua đêm chỉ có một vòng học và một giờ nghỉ; phiên đang chạy giữ số cũ", async () => {
    const user = await newUser();
    const cycle = { focusMin: 50, breakMin: 10, longBreakMin: 20, rounds: 2 };
    const save = (value: object) => admin`update app.profiles set settings = ${admin.json({ pomodoro: value } as never)} where id = ${user}`;
    await save(cycle);
    let session = await start(user, { mode: "pomodoro" });
    await save({ ...cycle, focusMin: 1 });
    await pass(user, 55);
    session = (await now(user))!;
    expect(session).toMatchObject({ cycle, state: "running", phase: "break", focusSec: 3000, round: 1 });
    session = await done(session, "skip_break", user);
    expect(session).toMatchObject({ state: "running", phase: "focus", round: 2 });
    await pass(user, 600);
    session = (await now(user))!;
    expect(session).toMatchObject({ state: "paused", stoppedBy: "break_over", focusSec: 6000, round: 3, phase: "focus" });
    expect(await done(session, "finish", user)).toMatchObject({ focusSec: 6000 });
  });

  it("bấm giờ quên 5 tiếng: chốt ở mốc 4 giờ và hỏi lại", async () => {
    const user = await newUser();
    await start(user);
    await pass(user, 300);
    expect(await now(user)).toMatchObject({ state: "paused", stoppedBy: "idle", focusSec: 4 * 3600 });
  });

  it("dưới 1 phút thì không lưu; hủy thì không ghi giờ nào và không trừ task; bắt đầu lại được ngay", async () => {
    const user = await newUser(), task = await taskOf(user, 60);
    expect(await done(await start(user, { mode: "stopwatch", taskId: task.id }), "finish", user)).toBeNull();
    const second = await start(user, { mode: "stopwatch", taskId: task.id });
    await pass(user, 30);
    expect(await done(second, "cancel", user)).toBeNull();
    expect(await act(second, "finish", user)).toMatchObject(NOT_FOUND);
    expect(await leftOf(user, task.id)).toBe(60);
    const [{ live }] = await admin`select count(*)::int as live from app.focus_segments where user_id = ${user} and deleted_at is null`;
    expect(live).toBe(0);
    await start(user);
  });
});

describe("cùng lúc", () => {
  const holdUser = (user: string) => (tx: Tx) => tx`select 1 from app.user_state where user_id = ${user} for update`;

  it("hai lần bắt đầu cùng lúc: một phiên, lệnh kia nhận 409 kèm phiên đang có", async () => {
    const user = await newUser();
    const press = () => call(user, "POST", "/focus/sessions", { mode: "stopwatch" });
    const [first, second] = await queued(holdUser(user), [press, press]);
    expect(first.status).toBe(200);
    expect(second).toMatchObject({ ...RUNNING, error: { code: "FOCUS_RUNNING", details: { session: { id: first.data.id, state: "running" } } } });
    expect(await admin`select 1 from app.focus_sessions where user_id = ${user}`).toHaveLength(1);
    await done(first.data, "pause", user);
    expect(await press()).toMatchObject(RUNNING); // phiên đang dừng cũng tính
  });

  it("hai thiết bị cùng bấm dừng: một được, một nhận 409; cùng khóa thì hai lần là một", async () => {
    const user = await newUser(), session = await start(user);
    const [first, second] = await queued(holdUser(user), [() => act(session, "pause", user), () => act(session, "pause", user)]);
    expect([first.status, second]).toEqual([200, expect.objectContaining({ status: 409, error: expect.objectContaining({ code: "VERSION_CONFLICT" }) })]);
    const key = randomUUID(), again = () => call(user, "POST", `/focus/sessions/${session.id}/action`, { action: "resume" }, { version: 2, key });
    const [a, b] = [await again(), await again()];
    expect(b).toEqual(a);
    expect((await now(user))!.version).toBe(3);
  });

  it("hai thiết bị cùng kết thúc: chỉ trừ task một lần", async () => {
    const user = await newUser(), task = await taskOf(user, 60), session = await start(user, { mode: "stopwatch", taskId: task.id });
    await pass(user, 20);
    const answers = await queued(holdUser(user), [() => act(session, "finish", user), () => act(session, "finish", user)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 409]);
    expect(await leftOf(user, task.id)).toBe(40);
  });

  it("database tự chặn hai phiên mở và hai đoạn chồng nhau, dù không qua service", async () => {
    const user = await newUser(), { id } = await start(user);
    await expect(as(user, (tx) => tx`insert into app.focus_sessions (user_id, mode) values (${user}, 'stopwatch')`)).rejects.toMatchObject({ code: "23505" });
    await expect(as(user, (tx) => tx`insert into app.focus_segments (session_id, user_id, kind, start_at) values (${id}, ${user}, 'break', now())`))
      .rejects.toMatchObject({ code: "23P01" });
  });
});

describe("trả lại số phút", () => {
  const finished = async (user: string, taskId: string, minutes: number) => {
    const session = await start(user, { mode: "stopwatch", taskId });
    await pass(user, minutes);
    return done(session, "finish", user);
  };

  it("remaining chạm 0: trừ 10 trong 25, xóa thì trả đúng 10", async () => {
    const user = await newUser(), task = await taskOf(user, 10), session = await finished(user, task.id, 25);
    expect([session.appliedMin, await leftOf(user, task.id)]).toEqual([10, 0]);
    expect((await drop(session, user)).status).toBe(200);
    expect(await leftOf(user, task.id)).toBe(10);
    expect(await drop(session, user)).toMatchObject(NOT_FOUND);
    expect(await leftOf(user, task.id)).toBe(10);
  });

  it("sửa ước lượng ở giữa: vẫn trả đúng số đã trừ; đã bỏ ước lượng thì không tạo ra số nào", async () => {
    const user = await newUser(), task = await taskOf(user, 60), session = await finished(user, task.id, 20);
    const { version } = await as(user, (tx) => getTask(tx, task.id));
    await as(user, (tx) => updateTask(tx, task.id, version, { estimatedMin: 90 }));
    expect(await leftOf(user, task.id)).toBe(70);
    await drop(session, user);
    expect(await leftOf(user, task.id)).toBe(90);

    const other = await taskOf(user, 60), second = await finished(user, other.id, 20);
    const at = (await as(user, (tx) => getTask(tx, other.id))).version;
    await as(user, (tx) => updateTask(tx, other.id, at, { estimatedMin: null }));
    expect((await drop(second, user)).status).toBe(200);
    expect(await leftOf(user, other.id)).toBeNull();
  });

  it("trả lại không bao giờ vượt ước lượng hiện tại, và không làm số còn lại giảm; qua xóa, đổi task và bớt phút", async () => {
    const user = await newUser();
    const estimate = async (id: string, ...values: (number | null)[]) => {
      for (const estimatedMin of values) await as(user, async (tx) => updateTask(tx, id, (await getTask(tx, id)).version, { estimatedMin }));
    };
    const studied = async (...values: (number | null)[]) => {
      const task = await taskOf(user, 60), session = await finished(user, task.id, 50);
      await estimate(task.id, ...values);
      return { task, session };
    };
    const other = await taskOf(user, 100);
    for (const [values, left] of [[[null, 60], 60], [[20], 20]] as const) {
      const byDelete = await studied(...values);
      expect((await drop(byDelete.session, user)).status).toBe(200);
      expect(await leftOf(user, byDelete.task.id)).toBe(left);
      const byMove = await studied(...values);
      expect((await edit(byMove.session, { taskId: other.id }, user)).status).toBe(200);
      expect(await leftOf(user, byMove.task.id)).toBe(left);
      const byTrim = await studied(...values);
      expect((await edit(byTrim.session, { minutes: 5 }, user)).data.appliedMin).toBe(5);
      expect(await leftOf(user, byTrim.task.id)).toBe(left);
    }
    // Người dùng tự đặt số còn lại cao hơn ước lượng: trả lại không kéo nó xuống, và không đổi gì thì plan_rev đứng yên.
    const high = await studied();
    await as(user, async (tx) => updateTask(tx, high.task.id, (await getTask(tx, high.task.id)).version, { remainingMin: 200 }));
    const before = await revisions(user);
    await drop(high.session, user);
    expect(await leftOf(user, high.task.id)).toBe(200);
    expect(await revisions(user)).toEqual({ sync: before.sync + 1, plan: before.plan });
  });

  it("bớt phút: trả phần dư; bớt mà số đã trừ vẫn nằm trong giờ còn lại thì không đổi task; không thêm được phút", async () => {
    const user = await newUser(), task = await taskOf(user, 60), session = await finished(user, task.id, 40);
    const less = (await edit(session, { minutes: 15 }, user)).data;
    expect([less.appliedMin, minutesOf(less), await leftOf(user, task.id)]).toEqual([15, 15, 45]);
    expect(await edit(less, { minutes: 16 }, user)).toMatchObject(invalidAt("minutes"));
    expect(await edit(session, { minutes: 5 }, user)).toMatchObject(CONFLICT);
    const small = await taskOf(user, 10), long = await finished(user, small.id, 30);
    expect((await edit(long, { minutes: 20 }, user)).data.appliedMin).toBe(10);
    expect(await leftOf(user, small.id)).toBe(0);
  });

  it("đổi sang task khác, sang môn, rồi bỏ: task cũ được trả hết, task mới bị trừ; task đã xóa cũng được trả", async () => {
    const user = await newUser(), [a, b] = [await taskOf(user, 60), await taskOf(user, 10)], session = await finished(user, a.id, 25);
    const moved = (await edit(session, { taskId: b.id }, user)).data;
    expect([moved.appliedMin, moved.taskId, await leftOf(user, a.id), await leftOf(user, b.id)]).toEqual([10, b.id, 60, 0]);
    const subject = await as(user, (tx) => createSubject(tx, { newSemester: { name: "HK" }, name: "Toán", color: "tasks" }));
    await as(user, async (tx) => deleteTask(tx, b.id, (await getTask(tx, b.id)).version));
    expect((await ok(user, "GET", `/focus/sessions?from=${today()}&to=${today()}`)).sessions[0]).toMatchObject({ lostTask: "own", taskId: null, title: null });
    const studied = (await edit(moved, { subjectId: subject.id }, user)).data;
    expect(studied).toMatchObject({ appliedMin: 0, taskId: null, subjectId: subject.id, lostTask: null });
    expect((await admin`select remaining_min from app.tasks where id = ${b.id}`)[0].remaining_min).toBe(10);
    expect((await edit(studied, { subjectId: null }, user)).data).toMatchObject({ subjectId: null });
  });
});
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

describe("ghi giờ đã học và danh sách", () => {
  it("23:30–00:30 chia 30 và 30 theo múi giờ hồ sơ; ngày đổi giờ mùa hè vẫn đúng", async () => {
    const user = await newUser();
    expect((await write(user, { time: "23:30", minutes: 60 })).status).toBe(200);
    const list = await ok(user, "GET", "/focus/sessions?from=2024-03-03&to=2024-03-05");
    expect(list.days).toEqual([{ date: "2024-03-03", focusSec: 0 }, { date: "2024-03-04", focusSec: 1800 }, { date: "2024-03-05", focusSec: 1800 }]);
    expect(list.sessions).toHaveLength(1);
    expect((await ok(user, "GET", "/focus/sessions?from=2024-03-05&to=2024-03-05")).days).toEqual([{ date: "2024-03-05", focusSec: 1800 }]);
    // New York 10/03/2024: 02:00 nhảy tới 03:00, nên 23:00 cộng 4 giờ thật là 04:00.
    await admin`update app.profiles set timezone = 'America/New_York' where id = ${user}`;
    await write(user, { date: "2024-03-09", time: "23:00", minutes: 240 });
    expect((await ok(user, "GET", "/focus/sessions?from=2024-03-09&to=2024-03-10")).days.map((day: { focusSec: number }) => day.focusSec)).toEqual([3600, 10800]);
  });

  it("trừ vào task; không ở tương lai; không chồng phiên khác; xóa rồi thì ghi lại được giờ đó", async () => {
    const user = await newUser(), task = await taskOf(user, 60);
    const { data: session } = await write(user, { taskId: task.id });
    expect(session).toMatchObject({ source: "manual", state: "done", appliedMin: 30, focusSec: 1800, startedAt: "2024-03-04T01:00:00.000Z" });
    expect(await leftOf(user, task.id)).toBe(30);
    expect(await write(user, { time: "08:29", taskId: task.id })).toMatchObject(OVERLAP);
    expect(await leftOf(user, task.id)).toBe(30); // lệnh hỏng thì task cũng không bị trừ
    expect((await write(user, { time: "08:30" })).status).toBe(200);
    expect(await write(user, { date: today(), time: "23:59", minutes: 60 })).toMatchObject(invalidAt("minutes"));
    expect(await write(user, { taskId: randomUUID() })).toMatchObject(invalidAt("taskId"));
    await drop(session, user);
    expect((await write(user, {})).status).toBe(200);
  });

  it("đồng hồ bị quên không chiếm giờ sau đích của nó, nhưng giờ thật của nó thì có", async () => {
    const user = await newUser(), session = await start(user, { mode: "countdown", targetMin: 25 });
    await pass(user, 1440);
    const at = (minutes: number) => {
      const [date, time] = new Date(Date.parse(session.startedAt) + (minutes - 1440) * 60_000 + 7 * 3_600_000).toISOString().split("T");
      return { date, time: time.slice(0, 5), minutes: 10 };
    };
    expect(await write(user, at(10))).toMatchObject(OVERLAP);
    expect((await write(user, at(60))).status).toBe(200);
    const seen = (await now(user))!;
    expect(seen).toMatchObject({ state: "paused", stoppedBy: "target", focusSec: 1500, version: 1 });
    expect(await done(seen, "finish", user)).toMatchObject({ focusSec: 1500 });
  });

  it("phiên chưa xong không nằm trong danh sách, không sửa hay xóa được; thiếu phiên bản thì bị từ chối", async () => {
    const user = await newUser(), session = await start(user);
    expect((await ok(user, "GET", `/focus/sessions?from=${today()}&to=${today()}`)).sessions).toEqual([]);
    expect(await edit(session, { minutes: 1 }, user)).toMatchObject(NOT_NOW);
    expect(await drop(session, user)).toMatchObject(NOT_NOW);
    expect((await call(user, "POST", `/focus/sessions/${session.id}/action`, { action: "pause" })).status).toBe(422);
    expect((await act(session, "ngủ", user)).status).toBe(422);
  });
});

describe("quyền và Hub", () => {
  let [a, b, c]: string[] = [];
  let hub: string;
  beforeAll(async () => {
    [a, b, c] = await createProfiles(["An", "Bình", "Chi"]);
    hub = await hubOf(a, b, c);
  });
  const hubTask = (...users: string[]) => as(a, (tx) => createHubTask(tx, hub, {
    title: "Slide nhóm", estimatedMin: 60, assignees: users.map((userId, i) => ({ userId, isPrimary: i === 0 })),
  }));

  it("người khác, kể cả cùng nhóm, không đọc và không sửa được phiên nào", async () => {
    const task = await hubTask(a, b), session = await start(a, { mode: "stopwatch", hubTaskId: task.id });
    expect(session).toMatchObject({ hubTaskId: task.id, title: "Slide nhóm", hub: { id: hub, name: "Nhóm" } });
    await pass(a, 10);
    expect(await now(b)).toBeNull();
    for (const answer of [await act(session, "finish", b), await edit(session, { minutes: 1 }, b), await drop(session, b)]) expect(answer).toMatchObject(NOT_FOUND);
    const finished = await done(session, "finish", a);
    expect(finished).toMatchObject({ appliedMin: 0 });
    expect((await ok(b, "GET", `/focus/sessions?from=${today()}&to=${today()}`)).sessions).toEqual([]);
    // Ước lượng chung, phiên bản và nhật ký của nhóm không đổi: không ai trong nhóm biết phiên này tồn tại.
    expect([...await admin`select estimated_min, version::int from app.hub_tasks where id = ${task.id}`]).toEqual([{ estimated_min: 60, version: task.version }]);
    const [{ open }] = await admin`select bool_or(has_table_privilege(r, t, 'select') or has_any_column_privilege(r, t, 'select')) as open
      from unnest(array['app_hub', 'app_access', 'app_worker', 'app_jobs', 'app_reminder', 'anon', 'authenticated']) r, unnest(array['app.focus_sessions', 'app.focus_segments']) t`;
    expect(open).toBe(false);
  });

  it("chỉ bắt đầu và ghi giờ được với task nhóm đang giao cho mình", async () => {
    const task = await hubTask(b), [outsider] = await createProfiles(["Người ngoài"]);
    for (const user of [c, outsider]) {
      expect(await call(user, "POST", "/focus/sessions", { mode: "stopwatch", hubTaskId: task.id })).toMatchObject(invalidAt("hubTaskId"));
      expect(await write(user, { hubTaskId: task.id })).toMatchObject(invalidAt("hubTaskId"));
    }
    const mine = await taskOf(a, 30);
    expect(await call(b, "POST", "/focus/sessions", { mode: "stopwatch", taskId: mine.id })).toMatchObject(invalidAt("taskId"));
  });

  it("bị gỡ khỏi task, task bị xóa, rời Hub: giờ ở lại, và chỉ mất tên khi không còn xem được", async () => {
    const [x] = await createProfiles(["X"]);
    const own = await hubOf(a, x);
    const make = () => as(a, (tx) => createHubTask(tx, own, { title: "Bí mật nhóm", assignees: [{ userId: x, isPrimary: true }] }));
    const [first, second] = [await make(), await make()];
    await write(x, { hubTaskId: first.id });
    const running = await start(x, { mode: "stopwatch", hubTaskId: second.id });
    await as(a, (tx) => updateHubTask(tx, second.id, second.version, { assignees: [] }));
    expect(await now(x)).toMatchObject({ title: "Bí mật nhóm", lostTask: null });
    await as(a, (tx) => deleteHubTask(tx, second.id, second.version + 1));
    expect(await now(x)).toMatchObject({ title: null, hubTaskId: null, hub: null, lostTask: "hub" });
    await pass(x, 5);
    expect(await done((await now(x))!, "finish", x)).toMatchObject({ lostTask: "hub", focusSec: expect.any(Number), id: running.id });
    await as(x, (tx) => leaveHub(tx, own));
    const list = await ok(x, "GET", "/focus/sessions?from=2024-03-04&to=2024-03-04");
    expect(list.sessions[0]).toMatchObject({ title: null, hubTaskId: null, hub: null, lostTask: "hub", focusSec: 1800 });
    expect(JSON.stringify(list)).not.toContain("Bí mật nhóm");
    expect(JSON.stringify(list)).not.toContain(first.id);
    // Vẫn bớt phút được, và giữ liên kết cũ.
    expect((await edit(list.sessions[0], { minutes: 10 }, x)).data).toMatchObject({ focusSec: 600, lostTask: "hub" });
  });
});
