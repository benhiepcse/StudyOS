import { readActivity, visibleHub } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import type { OverviewDTO } from "./domain";
import { readSprints } from "./service";

const UPCOMING_DAYS = 14;
const UPCOMING_LIMIT = 8;
const ACTIVITY_LIMIT = 8;

/** Gọi trong withActor với `snapshot`. Chỉ dùng dữ liệu chung của Hub: không gì ở đây nói về lịch riêng của ai. */
export async function getOverview(tx: Tx, hubId: string): Promise<OverviewDTO> {
  await visibleHub(tx, hubId);
  const [sprint = null] = await readSprints(tx, { hubId, active: true });
  const [counts] = await tx<OverviewDTO["counts"][]>`
    select count(*)::int as total, (count(*) filter (where status = 'done'))::int as done,
      (count(*) filter (where status = 'in_progress'))::int as "inProgress", (count(*) filter (where status = 'review'))::int as review,
      (count(*) filter (where status <> 'done' and due_at < now()))::int as overdue
    from app.hub_tasks where hub_id = ${hubId} and deleted_at is null`;
  const load = await tx<OverviewDTO["load"]>`
    select m.user_id as "userId", count(t.id)::int as assigned, (count(t.id) filter (where a.done))::int as done,
      coalesce(sum(t.estimated_min) filter (where not a.done), 0)::int as "estimatedMin"
    from app.hub_members m
      left join app.hub_assignments a on a.hub_id = m.hub_id and a.user_id = m.user_id and a.withdrawn_at is null
      left join app.hub_tasks t on t.id = a.task_id and t.deleted_at is null
    where m.hub_id = ${hubId} and m.status = 'active'
    group by m.user_id, m.joined_at order by m.joined_at, m.user_id`;
  // "Hôm nay" theo múi giờ của người xem. Mốc kéo dài hết ngày của nó, nên đứng sau các task đến hạn trong ngày đó.
  const upcoming = await tx`
    with me as (select timezone as tz, (now() at time zone timezone)::date as today from app.profiles where id = app.actor_id())
    select kind, id, title, day, moment from (
      select 'task' as kind, id, title, null as day, due_at as moment
      from app.hub_tasks, me
      where hub_id = ${hubId} and deleted_at is null and status <> 'done'
        and due_at >= now() and due_at < (today + ${UPCOMING_DAYS + 1}::int)::timestamp at time zone tz
      union all
      select 'milestone', id, title, due_on::text, (due_on + 1)::timestamp at time zone tz
      from app.milestones, me
      where hub_id = ${hubId} and done_at is null and due_on between today and today + ${UPCOMING_DAYS}::int
    ) x order by moment, kind desc, id limit ${UPCOMING_LIMIT}`;
  return {
    sprint,
    counts,
    load: [...load],
    upcoming: upcoming.map(({ kind, id, title, day, moment }) => ({ kind, id, title, at: day ?? moment.toISOString() })),
    activity: await readActivity(tx, hubId, { limit: ACTIVITY_LIMIT }),
  };
}
