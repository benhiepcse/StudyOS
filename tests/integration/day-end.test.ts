import { afterAll, describe, expect, it } from "vitest";
import { createHubTask, setPart } from "@/modules/hub-tasks/service";
import { createHub } from "@/modules/hubs/service";
import { listNotifications } from "@/modules/notifications/service";
import { createTask, transitionTask } from "@/modules/tasks/service";
import { type Tx, withActor } from "@/shared/db/client";
import { withWorker } from "@/shared/db/worker";
import { admin, cleanup, createProfiles } from "./helpers";

// Như reminders.test.ts: app.send_day_ends gửi cho MỌI tài khoản của database dùng chung, nên ở đây nó chỉ chạy trong transaction
// luôn hoàn tác. Các test khác hỏi app.due_day_ends, hàm chỉ đọc, vào năm 2041.

afterAll(cleanup);

const DAY = "2041-03-06", NEXT = "2041-03-07";
const at = (time: string, date = DAY) => `${date}T${time}:00+07:00`;
const as = <T>(user: string, run: (tx: Tx) => Promise<T>) => withActor(user, run);
const newUser = async () => (await createProfiles(["An"]))[0]!;
const task = (user: string, time: string, date = DAY) => as(user, (tx) => createTask(tx, { title: "Tên riêng", due: { date, time } }));
const due = async (user: string, when: string) => (await admin`select data from app.due_day_ends(${when}) where user_id = ${user}`).map(({ data }) => data);
const TWO = [{ day: DAY, count: 2 }];

describe("thông báo cuối ngày", () => {
  it("từ 21:00 tới trưa hôm sau, đếm việc của đúng ngày đó, theo múi giờ hồ sơ", async () => {
    const user = await newUser();
    for (const [time, date] of [["18:00", DAY], ["23:59", DAY], ["00:00", NEXT], ["23:59", "2041-03-05"]] as const) await task(user, time, date);
    expect([await due(user, at("20:59")), await due(user, at("21:00")), await due(user, at("23:59"))]).toEqual([[], TWO, TWO]);
    expect([await due(user, at("11:59", NEXT)), await due(user, at("12:00", NEXT))]).toEqual([TWO, []]);
    await admin`update app.profiles set timezone = 'America/New_York' where id = ${user}`;
// 09:00 sáng ở đó: nói về hôm qua, gồm việc hạn 11:59 ngày 05 theo giờ ở đó.
    expect(await due(user, at("21:00"))).toEqual([{ day: "2041-03-05", count: 1 }]);
  });

  it("việc xong thì không đếm; ngày không còn việc thì không báo; phần nhóm của mình được đếm tới khi mình xong", async () => {
    const user = await newUser(), one = await task(user, "18:00");
    await as(user, (tx) => transitionTask(tx, one.id, one.version, "completed"));
    expect(await due(user, at("21:00"))).toEqual([]);
    const hubTask = await as(user, async (tx) => {
      const { id } = await createHub(tx, { name: "Đồ án", color: "hub" });
      return createHubTask(tx, id, { title: "Vẽ", due: { date: DAY, time: "20:00" }, assignees: [{ userId: user, isPrimary: true }] } as never);
    });
    expect(await due(user, at("21:00"))).toEqual([{ day: DAY, count: 1 }]);
    await as(user, (tx) => setPart(tx, hubTask.id, true));
    expect(await due(user, at("21:00"))).toEqual([]);
  });

  it("giờ yên lặng thì đợi; tắt nhắc hạn task thì im", async () => {
    const user = await newUser();
    await task(user, "18:00");
    await admin`update app.profiles set quiet_hours = '{"from": "20:00", "to": "07:00"}' where id = ${user}`;
    expect([await due(user, at("21:00")), await due(user, at("06:59", NEXT)), await due(user, at("07:00", NEXT))]).toEqual([[], [], [{ day: DAY, count: 1 }]]);
    await admin`update app.profiles set settings = '{"reminders": {"task": {"on": false, "before": [120]}}}' where id = ${user}`;
    expect(await due(user, at("07:00", NEXT))).toEqual([]);
  });

  it("một lần mỗi ngày, không có tên việc, và báo cho các máy đang mở", async () => {
    const user = await newUser();
    await task(user, "18:00");
    const undo = new Error("hoàn tác");
    await expect(admin.begin(async (tx) => {
      // now() của transaction không đổi được, nên việc và múi giờ được dời để lúc này là buổi tối của người đó.
      const [{ zone, day }] = await tx`
        select name as zone, (now() at time zone name)::date::text as day from pg_timezone_names
        where name ~ '^Etc/GMT[+-]' and (now() at time zone name)::time between '21:05' and '22:10' limit 1`;
      await tx`update app.profiles set timezone = ${zone} where id = ${user}`;
      await tx`update app.tasks set due_at = (${day}::date + time '12:00') at time zone ${zone} where owner_id = ${user}`;
      const rev = async () => (await tx`select sync_rev::int as rev from app.user_state where user_id = ${user}`)[0].rev as number;
      const before = await rev();
      await tx`set local role app_worker`;
      await tx`select app.send_day_ends()`;
      await tx`select app.send_day_ends()`;
      await tx`reset role`;
      expect([...(await tx`select kind, hub_id, data from app.notifications where user_id = ${user}`)]).toEqual([{ kind: "day_end", hub_id: null, data: { day, count: 1 } }]);
      expect(await rev()).toBe(before + 1);
      throw undo;
    })).rejects.toBe(undo);
  });

  it("app_worker chỉ gọi được hàm gửi; người dùng thấy thông báo của mình", async () => {
    await expect(withWorker((tx) => tx`select * from app.due_day_ends(now())`)).rejects.toMatchObject({ code: "42501" });
    const user = await newUser();
    await task(user, "18:00");
    await admin`insert into app.notifications (user_id, kind, data, dedup_key) select user_id, 'day_end', data, dedup_key from app.due_day_ends(${at("21:00")}) where user_id = ${user}`;
    expect((await as(user, (tx) => listNotifications(tx))).items).toMatchObject([{ kind: "day_end", hubId: null, data: { day: DAY, count: 1 } }]);
    expect(await due(user, at("21:01"))).toEqual([]);
  });
});
