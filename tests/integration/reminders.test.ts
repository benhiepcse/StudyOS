import type postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { createSubject } from "@/modules/academic/service";
import { createBlock } from "@/modules/calendar/service";
import { createExam } from "@/modules/exams/service";
import { createHubEvent } from "@/modules/hub-tasks/calendar";
import { createHubTask, setPart } from "@/modules/hub-tasks/service";
import { createHub, createInvite, joinHub, leaveHub, withCode } from "@/modules/hubs/service";
import { listNotifications } from "@/modules/notifications/service";
import { createTask, getTask, transitionTask, updateTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { withWorker } from "@/shared/db/worker";
import { revisions } from "./caller";
import { admin, cleanup, createProfiles } from "./helpers";

// app.send_reminders gửi cho MỌI tài khoản trong database dùng chung, nên ở đây nó chỉ chạy trong transaction luôn hoàn tác.
// Phần lớn test hỏi app.due_reminders, hàm chỉ đọc, vào năm 2041, khi chỉ có việc của tài khoản test.

afterAll(cleanup);

type Sql = postgres.Sql | postgres.TransactionSql;
const DAY = "2041-03-06"; // thứ Tư
/** Giờ Việt Nam của một ngày trong năm 2041. */
const at = (time: string, date = DAY) => `${date}T${time}:00+07:00`;
const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);
const newUser = async (name = "An") => (await createProfiles([name]))[0];
const task = (user: string, date: string, time: string, title = "Bài") => as(user, (tx) => createTask(tx, { title, due: { date, time } }));
const settings = (user: string, reminders: object, quiet: object = {}, zone = "Asia/Ho_Chi_Minh") =>
  admin`update app.profiles set settings = ${admin.json({ reminders } as never)}, quiet_hours = ${admin.json(quiet as never)}, timezone = ${zone} where id = ${user}`;
const exam = (user: string, title: string, time: string) => as(user, async (tx) => {
  const { id: subjectId } = await createSubject(tx, { newSemester: { name: "HK" }, name: title, color: "tasks" });
  return createExam(tx, { title, subjectId, start: { date: DAY, time }, durationMin: 60 });
});
const NIGHT = { from: "22:00", to: "07:00" };

/** Số phút của mốc trong từng lời nhắc tới lượt, kèm loại. */
const dueAt = async (user: string, when: string, sql: Sql = admin) =>
  (await sql`select kind, data ->> 'title' as title, split_part(dedup_key, ':', 5)::int as mark from app.due_reminders(${when}) where user_id = ${user}`)
    .map(({ kind, title, mark }) => `${kind} ${title} ${mark}`).sort();
/** Gửi thật những lời nhắc của riêng tài khoản test này, như send_reminders làm lúc `when`. */
const sendTo = (user: string, when: string) => admin`
  insert into app.notifications (user_id, kind, hub_id, data, dedup_key)
  select user_id, kind, hub_id, data, dedup_key from app.due_reminders(${when}) where user_id = ${user} returning kind`;

async function hubOf(first: string, ...others: string[]) {
  const [id, invite] = await as(first, async (tx) => {
    const hub = await createHub(tx, { name: "Đồ án", color: "hub" });
    return [hub.id, await createInvite(tx, hub.id, 7)] as const;
  });
  const { code } = await withCode(first, id, invite);
  for (const other of others) await as(other, (tx) => joinHub(tx, code!));
  return id;
}

describe("mốc nhắc", () => {
  it("task: 1 ngày và 2 giờ; mỗi mốc một lần; tới hạn rồi thì thôi", async () => {
    const user = await newUser();
    await task(user, DAY, "18:00");
    expect(await dueAt(user, at("17:59", "2041-03-05"))).toEqual([]);
    expect(await dueAt(user, at("18:00", "2041-03-05"))).toEqual(["task_due_soon Bài 1440"]);
    await sendTo(user, at("18:00", "2041-03-05"));
    expect(await dueAt(user, at("18:01", "2041-03-05"))).toEqual([]);
    expect(await dueAt(user, at("15:59"))).toEqual([]);
    expect(await dueAt(user, at("16:00"))).toEqual(["task_due_soon Bài 120"]);
    await sendTo(user, at("16:00"));
    expect(await dueAt(user, at("17:59"))).toEqual([]);
    expect(await dueAt(user, at("18:00"))).toEqual([]);
  });

  it("máy tắt qua cả hai mốc, hoặc việc vừa tạo: chỉ mốc gần nhất, một lời nhắc", async () => {
    const user = await newUser();
    await task(user, DAY, "18:00");
    expect(await dueAt(user, at("17:00"))).toEqual(["task_due_soon Bài 120"]);
    await sendTo(user, at("17:00"));
    expect(await dueAt(user, at("17:01"))).toEqual([]);
  });

  it("đổi hạn thì nhắc theo hạn mới; đổi về hạn cũ thì mốc đã báo không báo lại", async () => {
    const user = await newUser(), { id } = await task(user, DAY, "18:00");
    const move = (time: string) => as(user, async (tx) => updateTask(tx, id, (await getTask(tx, id)).version, { due: { date: DAY, time } }));
    await sendTo(user, at("16:00"));
    await move("20:00");
    expect(await dueAt(user, at("16:30"))).toEqual(["task_due_soon Bài 1440"]); // bù mốc 1 ngày của hạn mới
    await sendTo(user, at("16:30"));
    expect(await dueAt(user, at("18:00"))).toEqual(["task_due_soon Bài 120"]);
    await move("18:00");
    expect(await dueAt(user, at("16:31"))).toEqual([]);
  });

  it("task xong hoặc đã xóa thì không nhắc; tắt loại nào thì loại đó im; mốc theo Cài đặt", async () => {
    const user = await newUser(), one = await task(user, DAY, "18:00", "A");
    await task(user, DAY, "18:00", "B");
    await as(user, (tx) => transitionTask(tx, one.id, one.version, "completed"));
    await admin`update app.tasks set deleted_at = now() where owner_id = ${user} and title = 'B'`;
    expect(await dueAt(user, at("17:00"))).toEqual([]);
    await task(user, DAY, "18:00", "C");
    await settings(user, { task: { on: false, before: [120] } });
    expect(await dueAt(user, at("17:00"))).toEqual([]);
    await settings(user, { task: { on: true, before: [30] } });
    expect([await dueAt(user, at("17:00")), await dueAt(user, at("17:30"))]).toEqual([[], ["task_due_soon C 30"]]);
  });

  it("lịch thi 7 ngày, 1 ngày, 2 giờ; phiên học mặc định tắt, bật thì trước 10 phút", async () => {
    const user = await newUser(), { id } = await task(user, "2041-05-01", "08:00", "Ôn");
    const moment = (time: string) => ({ date: DAY, time });
    await exam(user, "Toán", "09:00");
    await as(user, (tx) => createBlock(tx, { taskId: id, start: moment("20:00"), end: moment("21:00") }));
    expect(await dueAt(user, at("09:00", "2041-02-27"))).toEqual(["exam_soon Toán 10080"]);
    expect(await dueAt(user, at("09:00", "2041-03-05"))).toEqual(["exam_soon Toán 1440"]);
    expect(await dueAt(user, at("07:00"))).toEqual(["exam_soon Toán 120"]);
    expect(await dueAt(user, at("19:55"))).toEqual([]);
    await settings(user, { session: { on: true, before: [10] } });
    expect([await dueAt(user, at("19:49")), await dueAt(user, at("19:50"))]).toEqual([[], ["session_soon Ôn 10"]]);
  });
});

describe("giờ yên lặng", () => {
  const EVE = "2041-03-05";

  it("qua nửa đêm: mốc trong đêm đợi tới 07:00; hạn tới trước 07:00 thì báo từ 60 phút trước 22:00, đúng một lần", async () => {
    const user = await newUser();
    await settings(user, {}, NIGHT);
    await task(user, DAY, "23:30", "Muộn"); // mốc 1 ngày rơi vào 23:30 hôm trước
    await task(user, DAY, "06:00", "Sớm"); // mốc 2 giờ rơi vào 04:00
    expect(await dueAt(user, at("06:59", EVE))).toEqual([]);
    expect(await dueAt(user, at("20:59", EVE))).toEqual(["task_due_soon Sớm 1440"]);
    await sendTo(user, at("07:00", EVE));
    expect(await dueAt(user, at("20:59", EVE))).toEqual([]);
    expect(await dueAt(user, at("21:00", EVE))).toEqual(["task_due_soon Sớm 120"]);
    await sendTo(user, at("21:00", EVE));
    for (const time of ["21:59", "22:00", "23:45"]) expect(await dueAt(user, at(time, EVE)), time).toEqual([]);
    for (const time of ["00:30", "04:30", "06:59"]) expect(await dueAt(user, at(time)), time).toEqual([]);
    expect(await dueAt(user, at("07:00"))).toEqual(["task_due_soon Muộn 1440"]);
  });

  it("app tắt lúc 21:00, hay việc tạo lúc khuya: việc không đợi được vẫn báo trong đêm cho tới hạn; việc khác vẫn đợi", async () => {
    const user = await newUser();
    await settings(user, {}, NIGHT);
    await task(user, DAY, "06:00", "Sớm");
    await task(user, DAY, "07:00", "Đúng 7 giờ");
    await task(user, DAY, "07:01", "Sau 7 giờ");
    for (const when of [at("22:00", EVE), at("23:50", EVE), at("05:59")]) {
      expect(await dueAt(user, when), when).toEqual(["task_due_soon Sớm 120", "task_due_soon Đúng 7 giờ 120"]);
    }
    expect(await dueAt(user, at("06:00"))).toEqual(["task_due_soon Đúng 7 giờ 120"]);
    expect(await dueAt(user, at("07:00"))).toEqual(["task_due_soon Sau 7 giờ 120"]);
    // Mốc có giờ riêng trước 22:00 thì báo đúng giờ của nó, không bị kéo sớm; lỡ thì vẫn báo trong đêm.
    const late = await newUser();
    await settings(late, { task: { on: true, before: [120] } }, NIGHT);
    await task(late, EVE, "23:30", "Tối"); // mốc 21:30
    expect([await dueAt(late, at("21:29", EVE)), await dueAt(late, at("21:30", EVE)), await dueAt(late, at("22:30", EVE))])
      .toEqual([[], ["task_due_soon Tối 120"], ["task_due_soon Tối 120"]]);
  });

  it("việc khẩn vẫn báo: thi trong 2 giờ, họp trong 15 phút; task và mốc xa của kỳ thi thì không", async () => {
    const [user, other] = [await newUser(), await newUser("Bình")], hub = await hubOf(other, user);
    await settings(user, {}, NIGHT);
    await exam(user, "Thi", "06:30");
    await as(other, (tx) => createHubEvent(tx, hub, { title: "Họp", start: { date: DAY, time: "05:00" }, end: { date: DAY, time: "06:00" } }));
    await task(user, DAY, "05:30", "Task");
    for (const when of [at("07:00", "2041-03-05"), at("21:00", "2041-03-05")]) await sendTo(user, when);
    expect(await dueAt(user, at("04:29"))).toEqual([]);
    expect(await dueAt(user, at("04:30"))).toEqual(["exam_soon Thi 120"]);
    expect(await dueAt(user, at("04:45"))).toEqual(["exam_soon Thi 120", "meeting_soon Họp 15"]);
  });

  it("cùng một thời điểm, người ở múi giờ khác thì khác; khoảng trong ngày cũng được", async () => {
    const [vn, ny, noon] = [await newUser(), await newUser(), await newUser()];
    for (const user of [vn, ny, noon]) await admin`insert into app.tasks (owner_id, title, due_at) values (${user}, 'T', ${at("23:00")})`;
    await settings(vn, {}, NIGHT);
    await settings(ny, {}, NIGHT, "America/New_York");
    await settings(noon, {}, { from: "20:00", to: "21:30" });
    // 21:00 ở Việt Nam là 09:00 ở New York.
    expect([await dueAt(vn, at("21:00")), await dueAt(ny, at("21:00")), await dueAt(noon, at("21:00")), await dueAt(noon, at("21:30"))])
      .toEqual([["task_due_soon T 120"], ["task_due_soon T 120"], [], ["task_due_soon T 120"]]);
    // 11:00 ở Việt Nam là 23:00 ở New York.
    expect([await dueAt(vn, at("11:00")), await dueAt(ny, at("11:00"))]).toEqual([["task_due_soon T 1440"], []]);
  });
});

describe("Hub", () => {
  it("task nhóm chỉ nhắc người được giao chưa xong phần mình; họp nhắc mọi người đang ở trong nhóm; vừa rời thì không nhận gì", async () => {
    const [a, b, c, d] = await createProfiles(["An", "Bình", "Chi", "Dũng"]);
    const hub = await hubOf(a, b, c, d), start = { date: DAY, time: "18:00" };
    const shared = await as(a, (tx) => createHubTask(tx, hub, { title: "Slide", due: start, assignees: [b, c, d].map((userId) => ({ userId, isPrimary: userId === b })) }));
    await as(a, (tx) => createHubEvent(tx, hub, { title: "Họp", start, end: { date: DAY, time: "19:00" } }));
    await as(c, (tx) => setPart(tx, shared.id, true));
    await as(d, (tx) => leaveHub(tx, hub));
    const now = at("17:50"), both = ["meeting_soon Họp 15", "task_due_soon Slide 120"];
    expect([await dueAt(a, now), await dueAt(b, now), await dueAt(c, now), await dueAt(d, now)]).toEqual([[both[0]], both, [both[0]], []]);

    await sendTo(b, now);
    const kinds = () => as(b, async (tx) => (await listNotifications(tx)).items.filter(({ kind }) => kind.endsWith("_soon")));
    expect((await kinds()).map(({ hubId, data }) => [hubId, data.hubName, typeof data.title])).toEqual([[hub, "Đồ án", "string"], [hub, "Đồ án", "string"]]);
    await as(b, (tx) => leaveHub(tx, hub));
    expect((await kinds()).map(({ hubId, data }) => [hubId, data])).toEqual([[null, { hubName: "Đồ án" }], [null, { hubName: "Đồ án" }]]);
    await admin`update app.hubs set deleted_at = now(), delete_reason = 'vote', purge_after = now() + interval '30 days' where id = ${hub}`;
    expect(await dueAt(a, now)).toEqual([]);
  });

  it("phiên của task nhóm: có tên nhóm; rời nhóm thì không nhắc nữa", async () => {
    const [a, b] = await createProfiles(["An", "Bình"]), hub = await hubOf(a, b);
    const shared = await as(a, (tx) => createHubTask(tx, hub, { title: "Slide", assignees: [{ userId: b, isPrimary: true }] }));
    await as(b, (tx) => createBlock(tx, { hubTaskId: shared.id, start: { date: DAY, time: "20:00" }, end: { date: DAY, time: "21:00" } }));
    await settings(b, { session: { on: true, before: [10] } });
    expect(await dueAt(b, at("19:55"))).toEqual(["session_soon Slide 10"]);
    await as(b, (tx) => leaveHub(tx, hub));
    expect(await dueAt(b, at("19:55"))).toEqual([]);
  });
});

describe("app.send_reminders", () => {
  const undo = new Error("hoàn tác");
  /** Gọi đúng như tiến trình nền, bằng vai trò app_worker. Mọi thứ được hoàn tác, nên không ai nhận được gì. */
  const rolledBack = (run: (tx: postgres.TransactionSql, send: () => Promise<number>) => Promise<void>) =>
    expect(admin.begin(async (tx) => {
      await run(tx, async () => {
        await tx`set local role app_worker`;
        const [{ n }] = await tx`select app.send_reminders() as n`;
        await tx`reset role`;
        return n;
      });
      throw undo;
    })).rejects.toBe(undo);
  const soon = (user: string, title = "Gấp") => admin`insert into app.tasks (owner_id, title, due_at) values (${user}, ${title}, now() + interval '1 hour')`;
  /** Chỉ lời nhắc: thành viên Hub còn nhận thông báo vào Hub và giao việc, từ các lệnh trong bài test. */
  const noticesOf = (sql: Sql, user: string) => sql`
    select kind, hub_id, data, dedup_key from app.notifications where user_id = ${user} and dedup_key like 'remind:%'`;

  it("ghi thông báo, tăng sync_rev đúng một lần cho mỗi người và gửi tín hiệu; chạy lại thì không có gì mới", async () => {
    const user = await newUser(), quiet = await newUser(), before = await revisions(user), other = await revisions(quiet);
    await soon(user);
    await soon(user, "Gấp hơn");
    await rolledBack(async (tx, send) => {
      const revOf = async (id: string) => (await tx`select sync_rev::int as sync, plan_rev::int as plan from app.user_state where user_id = ${id}`)[0];
      expect(await send()).toBeGreaterThanOrEqual(2);
      const notices = await noticesOf(tx, user);
      expect(notices.map(({ kind, hub_id, data }) => [kind, hub_id, data.title]).sort()).toEqual([["task_due_soon", null, "Gấp"], ["task_due_soon", null, "Gấp hơn"]]);
      expect(await revOf(user)).toEqual({ sync: before.sync + 1, plan: before.plan });
      expect(await revOf(quiet)).toEqual(other);
      const signals = await tx`select payload - 'id' as payload from realtime.messages where topic = ${`user:${user}`}`;
      expect(signals.map(({ payload }) => payload)).toEqual([{ sync_rev: before.sync + 1 }]);
      await tx`set local role app_runtime`;
      await tx`select set_config('app.actor_id', ${user}, true)`;
      const page = await listNotifications(tx as Tx);
      expect(page.unread).toBe(2);
      expect(page.items[0]).toMatchObject({ hubId: null, data: { taskId: expect.any(String), dueAt: expect.any(String) } });
      await tx`reset role`;
      await send();
      expect(await noticesOf(tx, user)).toHaveLength(2);
      expect((await revOf(user)).sync).toBe(before.sync + 1);
    });
    expect(await noticesOf(admin, user)).toEqual([]);
  });

  it("hai tiến trình cùng chạy: tiến trình đến sau bỏ qua, không chờ và không báo trùng", async () => {
    const user = await newUser();
    await soon(user);
    await rolledBack(async (tx, send) => {
      expect(await send()).toBeGreaterThan(0);
      let second = -1;
      await expect(withWorker(async (other) => {
        second = (await other`select app.send_reminders() as n`)[0].n;
        throw undo;
      })).rejects.toBe(undo);
      expect(second).toBe(0);
      expect(await noticesOf(tx, user)).toHaveLength(1);
    });
  });

  it("mỗi lần tối đa 50 dòng một người và 500 dòng cả thảy, phần còn lại đi ở lần sau; việc dồn đống của một người không làm người khác trễ", async () => {
    const [heavy, light, ...many] = await createProfiles(Array.from({ length: 13 }, (_, i) => `Người ${i}`));
    await rolledBack(async (tx, send) => {
      const pile = (user: string, n: number, wait: string) => tx`
        insert into app.tasks (owner_id, title, due_at) select ${user}, 'T' || n, now() + ${wait}::interval from generate_series(1, ${n}::int) n`;
      const got = async (user: string) => (await noticesOf(tx, user)).length;
      await pile(heavy, 600, "1 second");
      await pile(light, 1, "1 minute");
      await send();
      expect([await got(heavy), await got(light)]).toEqual([50, 1]);
      for (const user of many) await pile(user, 60, "1 second");
      expect(await send()).toBe(500);
      await send();
      expect(await got(heavy)).toBeGreaterThanOrEqual(100);
      for (const user of many) expect(await got(user)).toBeGreaterThanOrEqual(50);
    });
  });

  /** Task nhóm sắp tới hạn, giao cho `users`. */
  async function urgentHub(first: string, ...users: string[]) {
    const hub = await hubOf(first, ...users);
    const shared = await as(first, (tx) => createHubTask(tx, hub, { title: "Nhóm gấp", assignees: users.map((userId, i) => ({ userId, isPrimary: i === 0 })) }));
    await admin`update app.hub_tasks set due_at = now() + interval '1 hour' where id = ${shared.id}`;
    return { hub, task: shared.id };
  }

  it("Hub đang bị một lệnh giữ: bỏ qua Hub đó mà không chờ, người khác vẫn được nhắc; người đang có lệnh khác cũng vậy", async () => {
    const [a, b, c, busy] = await createProfiles(["An", "Bình", "Chi", "Bận"]);
    const [held, free] = [await urgentHub(a, b), await urgentHub(a, c)];
    await soon(b);
    await soon(busy);
    await expect(withActor(b, async (leaving) => {
      await leaveHub(leaving, held.hub); // chưa commit: đang giữ khóa Hub và user_state của a và b
      await rolledBack(async (tx, send) => {
        await tx`set local lock_timeout = '1s'`;
        await send();
        expect((await noticesOf(tx, c)).map(({ hub_id }) => hub_id)).toEqual([free.hub]);
        expect((await noticesOf(tx, busy)).length).toBe(1);
        expect(await noticesOf(tx, b)).toEqual([]);
      });
      throw undo;
    })).rejects.toBe(undo);
    await rolledBack(async (tx, send) => {
      await send();
      expect((await noticesOf(tx, b)).map(({ hub_id }) => hub_id).sort()).toEqual([held.hub, null].sort());
    });
  });

  it.each([
    ["rời Hub", (task: string, user: string) => `update app.hub_members m set status = 'left', left_at = now() from app.hub_tasks t where t.id = '${task}' and m.hub_id = t.hub_id and m.user_id = '${user}'`],
    ["xong phần mình", (task: string, user: string) => `update app.hub_assignments set done = true where task_id = '${task}' and user_id = '${user}'`],
    ["bị gỡ khỏi task", (task: string, user: string) => `update app.hub_assignments set withdrawn_at = now(), is_primary = false where task_id = '${task}' and user_id = '${user}'`],
  ])("%s ngay trước lúc lượt nhắc có khóa Hub: không nhận gì, người khác vẫn nhận", async (_, change) => {
    const [a, b, c] = await createProfiles(["An", "Bình", "Chi"]), { task: shared } = await urgentHub(a, b, c);
    await rolledBack(async (tx, send) => {
      // Lượt nhắc đã tính danh sách lần đầu rồi mới gọi hàm khóa: cho lệnh kia xong đúng ở khe đó. Hàm giả mất theo transaction.
      await tx.unsafe(`create or replace function app.lock_free_hubs(p_hubs uuid[]) returns setof uuid
        language plpgsql security definer set search_path = '' as $f$ begin ${change(shared, b)}; return query select unnest(p_hubs); end $f$`);
      expect(await send()).toBeGreaterThan(0);
      expect(await noticesOf(tx, b)).toEqual([]);
      expect(await noticesOf(tx, c)).toHaveLength(1);
    });
  });

  it("app_reminder hẹp: không đăng nhập, không vượt RLS, không ghi được loại thông báo khác; không ai ngoài app_worker gọi được", async () => {
    const [role] = await admin`
      select rolcanlogin or rolbypassrls or rolsuper or rolcreaterole or rolcreatedb or rolreplication as wide,
        exists (select 1 from pg_auth_members where member = r.oid) as member, has_schema_privilege(r.oid, 'app', 'create') as can_create
      from pg_roles r where rolname = 'app_reminder'`;
    expect(role).toEqual({ wide: false, member: false, can_create: false });
    const writable = await admin`
      select table_name || '.' || column_name as name from information_schema.column_privileges
      where grantee = 'app_reminder' and privilege_type in ('INSERT', 'UPDATE') order by 1`;
    expect(writable.map(({ name }) => name)).toEqual([
      "notifications.data", "notifications.dedup_key", "notifications.hub_id", "notifications.kind", "notifications.user_id",
      "user_state.sync_rev", "user_state.updated_at"]);
    const user = await newUser();
    await rolledBack(async (tx) => {
      await tx`set local role app_reminder`;
      await expect(tx.savepoint((sp) => sp`insert into app.notifications (user_id, kind, dedup_key) values (${user}, 'hub_deleted', 'x')`))
        .rejects.toMatchObject({ code: "42501" });
      expect(await tx`select 1 from app.calendar_events where kind <> 'exam'`).toHaveLength(0);
      await tx`reset role`;
    });
    const callers = await admin`
      select p.proname, r.rolname from pg_proc p, pg_roles r
      where p.pronamespace = 'app'::regnamespace and p.proname in ('send_reminders', 'reminder_batch', 'due_reminders', 'quiet_window', 'reminder_marks', 'lock_free_hubs')
        and r.rolname in ('app_runtime', 'app_worker', 'app_hub', 'app_access', 'app_jobs', 'anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'execute')
      order by 1`;
    expect([...callers]).toEqual([{ proname: "lock_free_hubs", rolname: "app_hub" }, { proname: "send_reminders", rolname: "app_worker" }]); // app_hub là chủ
  });
});
