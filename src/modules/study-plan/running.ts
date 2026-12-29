import type { Tx } from "@/shared/db/client";

/** Kế hoạch còn đang chạy: chưa dừng, chưa qua ngày cuối. Bảng phải mang tên `p`. */
export const running = (tx: Tx) => tx`
  p.state = 'active' and p.deleted_at is null and p.end_date >= (now() at time zone (select timezone from app.profiles where id = app.actor_id()))::date`;

/** Task đang nằm trong kế hoạch học nào. */
export async function planOfTask(tx: Tx, taskId: string): Promise<{ id: string; title: string } | null> {
  const [plan] = await tx<{ id: string; title: string }[]>`
    select p.id, p.title from app.study_plan_items i join app.study_plans p on p.id = i.plan_id where i.task_id = ${taskId} and ${running(tx)} limit 1`;
  return plan ?? null;
}
