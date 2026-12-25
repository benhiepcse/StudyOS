import type { Tx } from "@/shared/db/client";
import type { UnscheduledDTO, UnscheduledItem } from "./domain";
import { myHubTasks } from "./hub";

const LIMIT = 100;

/**
 * Task cá nhân chưa xong, và task nhóm mà phần của mình chưa xong, khi không phiên nào của nó đang chạy hay sắp tới. Phiên
 * `displaced` không tính, vì nó chưa có chỗ. Hạn gần nhất trước, không có hạn đứng cuối, cùng hạn thì mới tạo trước.
 */
export async function listUnscheduled(tx: Tx): Promise<UnscheduledDTO> {
  const free = (column: "task_id" | "hub_task_id", id: ReturnType<Tx>) => tx`not exists (
    select 1 from app.time_blocks b
    where b.${tx(column)} = ${id} and b.user_id = app.actor_id() and b.deleted_at is null and b.placement = 'placed' and b.end_at > now())`;
  const rows = await tx<(Omit<UnscheduledItem, "dueAt"> & { dueAt: Date | null; total: number })[]>`
    select source, id, title, priority, "dueAt", "estimatedMin", "remainingMin", "subjectId", color, hub, version,
      (count(*) over ())::int as total
    from (
      select 'task' as source, t.id, t.title, t.priority, t.due_at as "dueAt", t.estimated_min as "estimatedMin",
        t.remaining_min as "remainingMin", t.subject_id as "subjectId", s.color, null::json as hub, t.version, t.created_at
      from app.tasks t left join app.subjects s on s.id = t.subject_id and s.deleted_at is null
      where t.deleted_at is null and t.status <> 'completed' and ${free("task_id", tx`t.id`)}
      union all
      select 'hub_task', h.id, h.title, h.priority, h.due_at, h.estimated_min, null, null, h.hub ->> 'color', h.hub, h.version, h.created_at
      from ${myHubTasks(tx)} where not h.done and ${free("hub_task_id", tx`h.id`)}
    ) found
    order by "dueAt" nulls last, created_at desc, id limit ${LIMIT}`;
  return {
    items: rows.map(({ total: _, ...row }) => ({ ...row, dueAt: row.dueAt?.toISOString() ?? null })),
    total: rows[0]?.total ?? 0,
  };
}
