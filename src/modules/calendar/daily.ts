import type { Tx } from "@/shared/db/client";
import { dayRange } from "@/shared/time/range";
import { profileZone } from "@/shared/time/zone";
import type { DailyDTO, DailyItem } from "./domain";
import { myHubTasks } from "./hub";

/**
 * Việc của một ngày: task cá nhân và phần việc Hub của mình. Một việc thuộc ngày đó khi hạn hoặc một phiên của nó rơi vào ngày,
 * hoặc nó được tick trong ngày. Xem hôm nay thì có thêm mọi việc chưa xong đã qua hạn. Không có giờ tick của phần việc Hub.
 */
export async function listDaily(tx: Tx, { date }: { date?: string }): Promise<DailyDTO> {
  const zone = await profileZone(tx), now = Temporal.Now.instant();
  const today = now.toZonedDateTimeISO(zone).toPlainDate().toString(), chosen = date ?? today;
  const range = dayRange(Temporal.PlainDate.from(chosen), zone), from = range.from.toString(), to = range.to.toString();
  const late = chosen === today ? now.toString() : null;
  const within = (column: ReturnType<Tx>) => tx`(${column} >= ${from} and ${column} < ${to})`;
  const planned = (column: "task_id" | "hub_task_id", id: ReturnType<Tx>) => tx`exists (
    select 1 from app.time_blocks b where b.${tx(column)} = ${id} and b.user_id = app.actor_id() and b.deleted_at is null
      and b.placement = 'placed' and b.start_at < ${to} and b.end_at > ${from})`;
  const overdue = (due: ReturnType<Tx>, done: ReturnType<Tx>) => (late ? tx`(not ${done} and ${due} < ${late})` : tx`false`);
  const rows = await tx<(Omit<DailyItem, "dueAt" | "group"> & { dueAt: Date | null; late: boolean })[]>`
    select source, id, title, priority, "dueAt", "estimatedMin", "remainingMin", "subjectId", color, hub, version, done, status,
      "progressPct", late
    from (
      select 'task' as source, t.id, t.title, t.priority, t.due_at as "dueAt", t.estimated_min as "estimatedMin",
        t.remaining_min as "remainingMin", t.subject_id as "subjectId", s.color, null::json as hub, t.version,
        t.status = 'completed' as done, t.status, t.progress_pct as "progressPct", t.created_at,
        coalesce(${overdue(tx`t.due_at`, tx`(t.status = 'completed')`)}, false) as late
      from app.tasks t left join app.subjects s on s.id = t.subject_id and s.deleted_at is null
      where t.deleted_at is null and (${within(tx`t.due_at`)} or ${planned("task_id", tx`t.id`)} or ${within(tx`t.completed_at`)}
        or ${overdue(tx`t.due_at`, tx`(t.status = 'completed')`)})
      union all
      select 'hub_task', h.id, h.title, h.priority, h.due_at, h.estimated_min, null, null, h.hub ->> 'color', h.hub, h.version,
        h.done, null, 0, h.created_at, coalesce(${overdue(tx`h.due_at`, tx`h.done`)}, false)
      from ${myHubTasks(tx)}
      where ${within(tx`h.due_at`)} or ${planned("hub_task_id", tx`h.id`)} or ${overdue(tx`h.due_at`, tx`h.done`)}
    ) found
    order by "dueAt" nulls last, created_at desc, id limit 200`;
  return {
    date: chosen,
    items: rows.map(({ late, ...row }) => ({ ...row, dueAt: row.dueAt?.toISOString() ?? null, group: row.done ? "done" : late ? "overdue" : "day" })),
  };
}
