import type { Tx } from "@/shared/db/client";

// Phần của Hub nằm trong lịch riêng của người gọi. Không import module của Hub, vì chúng import module này.

/**
 * Task nhóm mà người gọi đang được giao, dạng câu con có tên `h`. `done` là phần của chính họ, không phải của cả task: phiên và
 * hạn chót đi theo nó. RLS lọc Hub theo thành viên; Hub được tìm theo khóa cho từng dòng, để không phải xét mọi Hub.
 */
export const myHubTasks = (tx: Tx) => tx`(
  select t.id, t.title, t.priority, t.due_at, t.estimated_min, t.version, t.created_at, a.done, ${hubOf(tx, tx`a.hub_id`)} as hub
  from app.hub_assignments a join app.hub_tasks t on t.id = a.task_id
  where a.user_id = app.actor_id() and a.withdrawn_at is null and t.deleted_at is null
) h`;

/** HubRef của Hub có mã `id`. */
export const hubOf = (tx: Tx, id: ReturnType<Tx>) => tx`(
  select json_build_object('id', id, 'name', name, 'color', color) from app.hubs where id = ${id})`;
