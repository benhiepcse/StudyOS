import { visibleHub } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import { burndown, type BurndownSpan, type ScopeRow } from "./burndown";
import type { BurndownDayDTO, InsightDTO, SprintDTO } from "./domain";
import { readSprints } from "./service";

const COMPARED = 20;

/**
 * Gọi trong withActor với `snapshot`. Chỉ dùng dữ liệu chung của Hub: không gì ở đây được đọc lịch riêng của ai.
 * Không gửi `sprintId`: Sprint đang chạy, không có thì Sprint kết thúc gần nhất.
 */
export async function getInsight(tx: Tx, hubId: string, sprintId?: string): Promise<InsightDTO> {
  await visibleHub(tx, hubId);
  const sprints = await readSprints(tx, { hubId });
  // Chuỗi ISO so sánh được theo thứ tự thời gian.
  const completed = sprints.filter(({ state }) => state === "completed").sort((x, y) => (x.completedAt! < y.completedAt! ? -1 : 1));
  const info = sprintId ? sprints.find(({ id }) => id === sprintId.toLowerCase()) : (sprints.find(({ state }) => state === "active") ?? completed.at(-1));
  if (sprintId && !info) throw new ApiError("NOT_FOUND", 404);
  return {
    sprint: info
      ? { info, burndown: await readBurndown(tx, info), onTime: await readOnTime(tx, hubId, info.id), load: await readLoad(tx, hubId, info.id) }
      : null,
    onTime: await readOnTime(tx, hubId),
    load: await readLoad(tx, hubId),
    completed: completed.slice(-COMPARED).map(({ id, name, startOn, endOn, completedAt, summary }) => ({
      id, name, startOn, endOn, completedAt: completedAt!, total: summary!.total, done: summary!.done,
      // Tổng 0 điểm nghĩa là không ai nhập điểm, hoặc mọi điểm đều là 0: cả hai đều không so sánh được.
      points: summary!.points ? { total: summary!.points, done: summary!.donePoints } : null,
    })),
  };
}

async function readBurndown(tx: Tx, { id, startOn, endOn, startedAt }: SprintDTO): Promise<BurndownDayDTO[] | null> {
  if (!startedAt) return null;
  const day = (column: string) => tx`(${tx.unsafe(column)} at time zone p.timezone)::date::text`;
  const [span] = await tx<Pick<BurndownSpan, "createdOn" | "startedOn" | "lastOn">[]>`
    select ${day("s.created_at")} as "createdOn", ${day("s.started_at")} as "startedOn", ${day("coalesce(s.completed_at, now())")} as "lastOn"
    from app.sprints s, app.profiles p where s.id = ${id} and p.id = app.actor_id()`;
  // Sprint đã xong: chỉ những gì trước lúc kết thúc, nên việc dở được chuyển đi lúc đó không làm số còn lại tụt về 0.
  const rows = await tx<ScopeRow[]>`
    select l.task_id as "taskId", ${day("l.at")} as date, l.change, l.points
    from app.sprint_scope_log l join app.sprints s on s.id = l.sprint_id, app.profiles p
    where l.sprint_id = ${id} and p.id = app.actor_id() and (s.completed_at is null or l.at <= s.completed_at)
    order by l.id`;
  return burndown(rows, { startOn, endOn, ...span });
}

async function readOnTime(tx: Tx, hubId: string, sprintId?: string): Promise<InsightDTO["onTime"]> {
  const [counts] = await tx<Omit<InsightDTO["onTime"], "rate">[]>`
    select (count(*) filter (where status = 'done'))::int as done, (count(*) filter (where completed_at <= due_at))::int as "onTime",
      (count(*) filter (where status <> 'done' and due_at < now()))::int as overdue
    from app.hub_tasks where hub_id = ${hubId} and deleted_at is null and due_at is not null ${sprintId ? tx`and sprint_id = ${sprintId}` : tx``}`;
  return { ...counts, rate: counts.done ? counts.onTime / counts.done : null };
}

async function readLoad(tx: Tx, hubId: string, sprintId?: string): Promise<InsightDTO["load"]> {
  return [...(await tx<InsightDTO["load"]>`
    select m.user_id as "userId", count(t.id)::int as assigned, (count(t.id) filter (where a.done))::int as done,
      (case when count(t.id) filter (where not a.done) = 0 then 0 else sum(t.estimated_min) filter (where not a.done) end)::int as "estimatedMin",
      (count(t.id) filter (where not a.done and t.estimated_min is null))::int as unestimated
    from app.hub_members m
      left join app.hub_assignments a on a.hub_id = m.hub_id and a.user_id = m.user_id and a.withdrawn_at is null
      left join app.hub_tasks t on t.id = a.task_id and t.deleted_at is null ${sprintId ? tx`and t.sprint_id = ${sprintId}` : tx``}
    where m.hub_id = ${hubId} and m.status = 'active'
    group by m.user_id, m.joined_at order by m.joined_at, m.user_id`)];
}
