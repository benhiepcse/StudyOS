import type { Interval } from "@/modules/calendar/domain";
import { fixedBetween, spanOf } from "@/modules/calendar/fixed";
import { myHubTasks } from "@/modules/calendar/hub";
import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";
import { ApiError } from "@/shared/http/errors";
import type { KeptReason, UndoDTO } from "./dto";
import { clock } from "./load";

// Hoàn tác lần xếp lịch gần nhất, xét riêng từng phiên. Phiên không trả về được thì đứng yên và được nêu lý do.

type Applied = {
  id: string;
  itemId: string;
  title: string;
  before: (Interval & { origin: string; planId: string | null; clashed: boolean }) | null;
  after: Interval | null;
  afterVersion: number;
  version: number;
  gone: boolean;
};

const overlaps = (a: Interval, b: Interval) => Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt);

export async function undoPlan(tx: Tx, id: string): Promise<UndoDTO> {
  await beginWrite(tx, { plan: true });
  const [plan] = await tx`select state from app.schedule_plans where id = ${id}`;
  if (!plan) throw new ApiError("NOT_FOUND", 404);
  const [latest] = await tx`
    select id, state from app.schedule_plans where state in ('applied', 'undone') order by applied_rev desc limit 1`;
  if (latest?.id !== id || latest.state !== "applied") throw new ApiError("PLAN_NOT_LATEST", 409);

  const rows = await tx<Applied[]>`
    select b.id, coalesce(b.task_id, b.hub_task_id) as "itemId", coalesce(t.title, b.hub_task_title) as title, a.before, a.after,
      a.after_version as "afterVersion", b.version,
      coalesce((t.status = 'completed' and b.study_kind is distinct from 'review') or t.deleted_at is not null, h.done, true) as gone
    from app.plan_applications a join app.time_blocks b on b.id = a.block_id
      left join app.tasks t on t.id = b.task_id left join ${myHubTasks(tx)} on h.id = b.hub_task_id
    where a.plan_id = ${id} order by b.start_at, b.id`;
  const reasons = await whyKept(tx, rows, Date.parse(await clock(tx)));
  const back = rows.filter((row) => !reasons.has(row.id));

  await restore(tx, back);
  if (back.length) await tx`update app.schedule_plans set state = 'undone', undone_at = now() where id = ${id}`;
  // Giờ rảnh do phương án thêm vào chỉ còn cần khi một phiên của nó ở lại đó.
  if (back.length) {
    await tx`
      delete from app.availability_exceptions e where plan_id = ${id} and not exists (
        select 1 from app.time_blocks b where b.plan_id = ${id} and b.deleted_at is null and b.placement = 'placed'
          and b.start_at < e.end_at and b.end_at > e.start_at)`;
  }
  return {
    id, state: back.length ? "undone" : "applied", undone: back.length,
    kept: rows.flatMap((row) => (reasons.has(row.id) ? [{ blockId: row.id, itemId: row.itemId, title: row.title, reason: reasons.get(row.id)! }] : [])),
  };
}

async function whyKept(tx: Tx, rows: Applied[], now: number): Promise<Map<string, KeptReason>> {
  const reasons = new Map<string, KeptReason>();
  for (const { id, gone, version, afterVersion, before, after } of rows) {
    // Giờ cũ đã qua thì trả về đó cũng vô ích: phiên thành một phiên bị lỡ.
    const begun = [before, after].some((time) => time && Date.parse(time.startAt) <= now);
    if (gone) reasons.set(id, "TASK_GONE");
    else if (version !== afterVersion) reasons.set(id, "CHANGED");
    else if (begun) reasons.set(id, "STARTED");
  }
  const olds = rows.flatMap(({ before }) => before ?? []);
  if (!olds.length) return reasons;

  const range = spanOf(olds);
  const fixed = await fixedBetween(tx, range);
  const placed = await tx<{ id: string; startAt: Date; endAt: Date }[]>`
    select id, start_at as "startAt", end_at as "endAt" from app.time_blocks
    where deleted_at is null and placement = 'placed' and start_at < ${range.to.toString()} and end_at > ${range.from.toString()}`;
  const sessions = placed.map((block) => ({ id: block.id, startAt: block.startAt.toISOString(), endAt: block.endAt.toISOString() }));
  const mine = new Set(rows.map(({ id }) => id));
  // Một phiên phải ở lại thì chỗ nó đang chiếm có thể chặn phiên khác, nên xét lại tới khi không thêm phiên nào.
  for (let again = true; again;) {
    again = false;
    const staying = sessions.filter(({ id }) => !mine.has(id) || reasons.has(id));
    for (const { id, before } of rows) {
      if (!before || reasons.has(id)) continue;
      // Giờ cũ vốn đã trùng lịch cố định thì trả về đúng như trước.
      const taken = staying.some((other) => overlaps(before, other)) || (!before.clashed && fixed.some((item) => overlaps(before, item)));
      if (taken) { reasons.set(id, "TAKEN"); again = true; }
    }
  }
  return reasons;
}

/** Rời hết chỗ mới rồi mới vào chỗ cũ, cùng lý do với `writeChanges` trong service.ts. */
async function restore(tx: Tx, rows: Applied[]): Promise<void> {
  await tx`update app.time_blocks set placement = 'hidden' where id = any (${rows.map(({ id }) => id)}::uuid[])`;
  for (const { id, before } of rows) {
    await tx`
      update app.time_blocks set ${before
        // Đề xuất cũ có thể đã được dọn, khi đó phiên không còn thuộc đề xuất nào.
        ? tx`start_at = ${before.startAt}, end_at = ${before.endAt}, origin = ${before.origin}, deleted_at = null,
            plan_id = (select p.id from app.schedule_plans p where p.id = ${before.planId})`
        : tx`deleted_at = now()`},
        placement = 'placed', version = version + 1, updated_at = now()
      where id = ${id}`;
  }
}
