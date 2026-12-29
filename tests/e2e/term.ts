import type { Browser } from "@playwright/test";
import type { HubTaskDTO, MilestoneDTO, SprintDTO } from "../../src/modules/hub-tasks/domain";
import { addDays, localParts } from "../../src/shared/time/local";
import { admin } from "../integration/helpers";
import { call } from "./data";
import { hubOf, people, type Person } from "./people";

export const today = () => localParts(Date.now(), "Asia/Ho_Chi_Minh").date;
export const inDays = (n: number) => addDays(today(), n);
/** The planned days from one day to another, counted from today. */
export const planned = (from: number, to: number) => ({ start: { date: inDays(from), time: "00:00" }, end: { date: inDays(to), time: "23:59" } });

/** Puts what has just happened in a sprint some days back. Only the sprints of a test are ever given here. */
export async function back(sprint: string, days: number) {
  const gap = `${days} days`;
  await admin`update app.sprint_scope_log set at = at - ${gap}::interval where sprint_id = ${sprint}`;
  await admin`update app.sprints set created_at = created_at - ${gap}::interval, started_at = started_at - ${gap}::interval, completed_at = completed_at - ${gap}::interval where id = ${sprint}`;
}

/** A hub in its third sprint, with milestones, planned days and tasks that wait for each other. */
export async function term(browser: Browser, baseURL: string, names = ["Nguyễn Minh An", "Trần Thảo Vy", "Lê Quốc Huy", "Phạm Gia Linh"]) {
  const crowd = await people(browser, baseURL, names), [a, b, c, d] = crowd as [Person, Person, Person, Person], { id } = await hubOf(crowd, "Đồ án Nhúng K68", { icon: "circuit" });
  const sprint = (name: string, from: number, to: number) => call<SprintDTO>(a, "POST", `/hubs/${id}/sprints`, { name, startOn: inDays(from), endOn: inDays(to) });
  const add = async (title: string, sprintId: string | null, who: Person | null, more = {}) =>
    call<HubTaskDTO>(a, "POST", `/hubs/${id}/tasks`, { title, sprintId, ...(who && { assignees: [{ userId: who.id }] }), ...more });
  const move = (who: Person, task: HubTaskDTO, status: string) => call<HubTaskDTO>(who, "POST", `/hub-tasks/${task.id}/move`, { status });
  const wait = (task: HubTaskDTO, other: HubTaskDTO) => call<HubTaskDTO>(a, "POST", `/hub-tasks/${task.id}/deps`, { waitsFor: other.id });
  const finish = async (name: string, from: number, to: number, work: [string, Person, boolean][]) => {
    const one = await sprint(name, from, to);
    const tasks = [];
    for (const [title, who] of work) tasks.push(await add(title, one.id, who, { points: 2 }));
    await call(a, "POST", `/sprints/${one.id}/start`);
    for (const [i, [, who, done]] of work.entries()) if (done) await move(who, tasks[i]!, "done");
    await call(a, "POST", `/sprints/${one.id}/complete`, { moveTo: null });
    await back(one.id, -to);
    await admin`update app.sprints set created_at = created_at - ${`${to - from} days`}::interval, started_at = started_at - ${`${to - from} days`}::interval where id = ${one.id}`;
    // Everything was added on the first day, and the tasks were finished three days apart.
    await admin`update app.sprint_scope_log l set at = l.at - x.days * interval '1 day' from (
      select id, case change when 'added' then ${to - from}::int when 'done' then 3 * (row_number() over (partition by change order by id desc))::int else 0 end as days from app.sprint_scope_log where sprint_id = ${one.id}) x where l.id = x.id`;
    return one;
  };
  const one = await finish("Sprint 1: Chọn đề tài và linh kiện", -38, -25, [["Chốt đề tài", a, true], ["Lập danh sách linh kiện", b, true], ["Mua linh kiện", c, true]]);
  const two = await finish("Sprint 2: Mạch nguồn", -24, -9, [["Hàn mạch nguồn", b, true], ["Đo điện áp", c, true], ["Vẽ vỏ hộp", d, false], ["Thử tải", a, true]]);
  const three = await sprint("Sprint 3: Đọc cảm biến và gửi dữ liệu", -8, 5);
  await sprint("Sprint 4: Giao diện theo dõi", 6, 19);
  const circuit = await add("Vẽ sơ đồ mạch cảm biến", three.id, a, { points: 3, estimatedMin: 180, planned: planned(-8, -5), due: { date: inDays(1), time: "23:59" } });
  const read = await add("Đọc cảm biến DHT22", three.id, b, { points: 5, estimatedMin: 240, planned: planned(-4, 1), due: { date: inDays(3), time: "23:59" } });
  const send = await add("Gửi dữ liệu qua MQTT", three.id, c, { points: 5, planned: planned(2, 5) });
  const server = await add("Dựng máy chủ nhận dữ liệu", three.id, d, { points: 3, estimatedMin: 300, planned: planned(-3, 3) });
  await add("Thử mạch ngoài trời", three.id, a, { planned: planned(4, 4) });
  await call(a, "POST", `/sprints/${three.id}/start`);
  await back(three.id, 8);
  await move(a, circuit, "done");
  await move(c, send, "in_progress");
  await move(d, server, "review");
  await wait(read, circuit);
  await wait(send, read);
  await wait(send, server);
  const report = await add("Viết báo cáo giữa kỳ", null, b, { due: { date: inDays(9), time: "20:00" } });
  await add("Quay video giới thiệu", null, null);
  const milestone = (title: string, days: number) => call<MilestoneDTO>(a, "POST", `/hubs/${id}/milestones`, { title, dueOn: inDays(days) });
  await milestone("Nộp báo cáo giữa kỳ", 9);
  await milestone("Chạy thử trước thầy", 6);
  await call(a, "POST", "/notifications/read", {});
  return { crowd, a, b, c, d, id, sprints: { one, two, three }, tasks: { circuit, read, send, server, report } };
}
