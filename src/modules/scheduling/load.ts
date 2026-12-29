import { createHash } from "node:crypto";
import { fixedBetween } from "@/modules/calendar/fixed";
import { myHubTasks } from "@/modules/calendar/hub";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import { dayRange } from "@/shared/time/range";
import { profileZone } from "@/shared/time/zone";
import { running } from "@/modules/study-plan/running";
import { readRules, suggestedMin } from "./availability";
import type { PlanItem } from "./dto";
import { readLimits } from "./schema";
import { type AvailabilityException, MAX_WINDOW_DAYS, type SchedulingBlock, type SchedulingItem } from "./types";
import type { WarningsInput } from "./warnings";

// Đọc dữ liệu vào của engine từ database. RLS chỉ cho thấy dữ liệu của người gọi, và phần Hub mà họ đang ở trong.

/** Giờ của database, lấy sau khi đã có khóa: `now()` là lúc transaction bắt đầu, có thể trước lệnh vừa phải chờ. */
export async function clock(tx: Tx): Promise<string> {
  const [{ now }] = await tx<{ now: Date }[]>`select clock_timestamp() as now`;
  return now.toISOString();
}

/** Ngày địa phương chứa `now`. */
export const dayOf = (now: string, zone: string) => Temporal.Instant.from(now).toZonedDateTimeISO(zone).toPlainDate();

/** Mọi thứ engine cần, trừ nút được bấm và khoảng của nó. Lịch cố định được đọc tới `until`, ít nhất 31 ngày. */
export async function loadState(tx: Tx, now: string, until: string = now): Promise<WarningsInput> {
  const zone = await profileZone(tx);
  // Phần đã qua của hôm nay vẫn tính vào giới hạn mỗi ngày.
  const { from } = dayRange(dayOf(now, zone), zone);
  const horizon = Temporal.Instant.from(now).add({ hours: (MAX_WINDOW_DAYS + 1) * 24 });
  const end = Temporal.Instant.from(until);
  const to = Temporal.Instant.compare(end, horizon) > 0 ? end : horizon;

  const [profile] = await tx<{ settings: Record<string, unknown> }[]>`select settings from app.profiles where id = app.actor_id()`;
  if (!profile) throw new ApiError("NOT_FOUND", 404);
  const exceptions = await tx<{ kind: AvailabilityException["kind"]; startAt: Date; endAt: Date }[]>`
    select kind, start_at as "startAt", end_at as "endAt" from app.availability_exceptions
    where end_at > ${from.toString()} order by start_at, id`;
  const fixed = await fixedBetween(tx, { from, to });
  return {
    now, timezone: zone,
    items: await loadItems(tx),
    fixed: fixed.map(({ startAt, endAt }) => ({ startAt, endAt })),
    blocks: await loadBlocks(tx, from),
    availability: { rules: (await readRules(tx)).rules, exceptions: exceptions.map(iso) },
    limits: readLimits(profile.settings),
  };
}

const iso = <T extends { startAt: Date; endAt: Date }>(row: T) => ({ ...row, startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() });

/** Phiên của kế hoạch học được coi là khóa: chỉ kế hoạch đó mới dời chúng. */
async function loadBlocks(tx: Tx, from: Temporal.Instant): Promise<SchedulingBlock[]> {
  const rows = await tx<(Omit<SchedulingBlock, "startAt" | "endAt"> & { startAt: Date; endAt: Date })[]>`
    select id, coalesce(task_id, hub_task_id) as "itemId", start_at as "startAt", end_at as "endAt", locked or study_plan_id is not null as locked, version,
      case when origin = 'study' then 'schedule' else origin end as origin
    from app.time_blocks
    where deleted_at is null and placement = 'placed'
      and start_at > ${from.subtract({ hours: 24 }).toString()} and end_at > ${from.toString()}
    order by start_at, id`;
  return rows.map(iso);
}

/**
 * Task cá nhân đang mở mà không nằm trong kế hoạch học nào đang chạy, và phần chưa xong của mình trong các task nhóm. Việc cần trước không có trong danh sách này là việc của
 * người khác. Việc cần trước mà mình làm CÙNG người khác thì có trong danh sách, nên phải báo riêng bằng `cannotPlace`.
 */
async function loadItems(tx: Tx): Promise<SchedulingItem[]> {
  const rows = await tx<(Omit<SchedulingItem, "dueAt" | "cannotPlace"> & { dueAt: Date | null; blocked: boolean })[]>`
    select id, title, remaining_min as "remainingMin", priority, due_at as "dueAt", split_allowed as splittable,
      '{}'::uuid[] as "waitsFor", null::uuid as "hubId", false as blocked
    from app.tasks t where status <> 'completed' and deleted_at is null and not exists (
      select 1 from app.study_plan_items i join app.study_plans p on p.id = i.plan_id where i.task_id = t.id and ${running(tx)})
    union all
    select h.id, h.title, e.remaining_min, h.priority, h.due_at, true, d.ids, (h.hub ->> 'id')::uuid, d.shared
    from ${myHubTasks(tx)} left join app.hub_effort e on e.hub_task_id = h.id
      cross join lateral (
        select coalesce(array_agg(w.id order by w.id), '{}') as ids, coalesce(bool_or(exists (
          select 1 from app.hub_assignments o
          where o.task_id = w.id and o.user_id <> app.actor_id() and o.withdrawn_at is null and not o.done)), false) as shared
        from app.hub_task_deps p join app.hub_tasks w on w.id = p.waits_for
        where p.task_id = h.id and w.deleted_at is null and w.status <> 'done') d
    where not h.done
    order by id`;
  return rows.map(({ blocked, dueAt, ...item }) => ({
    ...item, dueAt: dueAt?.toISOString() ?? null, cannotPlace: blocked ? "BLOCKED_BY_DEPENDENCY" as const : null,
  }));
}

/**
 * Dấu của mọi dữ liệu mà đề xuất dựa vào. `plan_rev` không đủ: việc cần trước trong Hub đổi trạng thái có thể không tăng số đó.
 * Tên task không ảnh hưởng tới lịch, nên đổi tên không làm đề xuất hỏng. Nút và khoảng được lưu riêng, và không đổi.
 */
export const hashOf = ({ now, timezone, items, fixed, blocks, availability, limits }: WarningsInput): string =>
  createHash("sha256")
    .update(JSON.stringify([now, timezone, items.map(({ title: _, ...item }) => item), fixed, blocks, availability, limits]))
    .digest("hex");

/** Tên, nhóm và hạn được đọc lúc xem, theo quyền lúc đó. */
export async function itemsOf(tx: Tx, ids: string[]): Promise<Record<string, PlanItem>> {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return {};
  const rows = await tx<(Omit<PlanItem, "dueAt"> & { dueAt: Date | null })[]>`
    select id, 'task' as kind, title, null::json as hub, priority, due_at as "dueAt", remaining_min as "remainingMin", null::int as "suggestedMin"
    from app.tasks where id = any (${wanted}::uuid[]) and deleted_at is null
    union all
    select t.id, 'hub_task', t.title, (select json_build_object('id', b.id, 'name', b.name, 'color', b.color) from app.hubs b where b.id = t.hub_id),
      t.priority, t.due_at, e.remaining_min, case when h.id is not null then ${suggestedMin(tx)} end
    from app.hub_tasks t left join ${myHubTasks(tx)} on h.id = t.id left join app.hub_effort e on e.hub_task_id = t.id
    where t.id = any (${wanted}::uuid[]) and t.deleted_at is null`;
  return Object.fromEntries(rows.map((row) => [row.id, { ...row, dueAt: row.dueAt?.toISOString() ?? null }]));
}
