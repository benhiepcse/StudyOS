import { command } from "@/modules/hubs/service";
import { taskStatus } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import type { TimeRange } from "@/shared/time/range";
import { instantAt, profileZone } from "@/shared/time/zone";
import { type BlockDTO, blockConflict, type Interval } from "./domain";
import { fixedBetween, queryRange, spanOf } from "./fixed";
import { myHubTasks } from "./hub";
import type { BlockPatch, NewBlockInput, RangeQuery } from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập, nên câu truy vấn
// không lọc user_id. Mọi lệnh ghi phiên đều đổi lịch, nên dùng `plan: true`.
//
// Ý nghĩa của `placement` nằm trong 0004_time_blocks.sql. Chỉ phiên `placed` chiếm chỗ, và database không cho hai
// phiên như vậy chồng nhau.
//
// Phiên của task nhóm đi theo phần việc của chính người đó, và các lệnh của Hub tự ẩn, trả lại hay xóa nó: xem đầu file
// 0013_hub_calendar.sql. Ở đây chỉ đọc, tạo qua add_hub_block, và dời hay xóa như phiên khác.

const MAX_BLOCK_MS = 24 * 3_600_000; // trùng CHECK trong 0004_time_blocks.sql

export type BlockRow = Omit<BlockDTO, "startAt" | "endAt" | "conflict"> & {
  startAt: Date;
  endAt: Date;
  dueAt: Date | null;
  subjectId: string | null;
  taskCompleted: boolean;
  early: boolean;
};

/** Task nhóm không còn là việc của mình thì phiên cũ của nó là lịch sử, như phiên của task đã xong. Phiên ôn của kế hoạch học thì sống lâu hơn bài. */
const taskCompleted = (tx: Tx) => tx`coalesce(t.status = 'completed' and b.study_kind is distinct from 'review', h.done, true)`;

/** Phiên ôn đứng trước một phiên học của bài mà nó ôn. */
const early = (tx: Tx) => tx`(b.study_kind in ('review', 'group', 'final') and exists (
  select 1 from app.time_blocks l where l.study_plan_id = b.study_plan_id and l.study_kind in ('learn', 'practice') and l.deleted_at is null
    and l.placement = 'placed' and l.end_at > b.start_at and (l.task_id = b.task_id or l.task_id = any (
      select unnest(i.covers) from app.study_plan_items i where i.plan_id = b.study_plan_id and i.task_id = b.task_id))))`;

/** Phiên mà người dùng thấy được. Phiên ẩn, và phiên `displaced` của task đã xong, coi như không tồn tại. */
const visibleBlocks = (tx: Tx) => tx`
  select b.id, b.task_id as "taskId", b.hub_task_id as "hubTaskId", h.hub, coalesce(t.title, b.hub_task_title) as "taskTitle", b.start_at as "startAt", b.end_at as "endAt", b.locked,
    b.placement = 'displaced' as displaced, b.version, b.study_plan_id as "studyPlanId", b.study_kind as "studyKind", ${early(tx)} as early, coalesce(t.due_at, h.due_at) as "dueAt",
    t.subject_id as "subjectId", ${taskCompleted(tx)} as "taskCompleted"
  from app.time_blocks b left join app.tasks t on t.id = b.task_id left join ${myHubTasks(tx)} on h.id = b.hub_task_id
  where b.deleted_at is null and (b.placement = 'placed' or (b.placement = 'displaced' and not ${taskCompleted(tx)}))`;

const interval = ({ startAt, endAt }: BlockRow): Interval => ({
  startAt: startAt.toISOString(),
  endAt: endAt.toISOString(),
});

/** `fixed` phải có mọi sự kiện, buổi học và lịch họp nhóm chạm vào phiên, kể cả ở phần nằm ngoài khoảng đang xem. */
export function toBlock(row: BlockRow, fixed: Interval[]): BlockDTO {
  const { dueAt, subjectId: _, taskCompleted: __, early: before, ...rest } = row;
  const block = { ...rest, ...interval(row) };
  return { ...block, conflict: blockConflict(block, dueAt?.toISOString() ?? null, fixed) ?? (before ? "BEFORE_LEARNING" : null) };
}

/** Lịch cố định được đọc quanh cả phiên, không chỉ trong khoảng đang xem, nên mọi route báo cùng một `conflict`. */
async function toBlocks(tx: Tx, rows: BlockRow[]): Promise<BlockDTO[]> {
  if (!rows.length) return [];
  const fixed = await fixedBetween(tx, spanOf(rows.map(interval)));
  return rows.map((row) => toBlock(row, fixed));
}

// Đọc ---------------------------------------------------------------------------

/** Phiên chạm vào khoảng. */
export async function blockRowsBetween(tx: Tx, { from, to }: TimeRange): Promise<BlockRow[]> {
  // Phiên dài tối đa 24 giờ, nên chặn dưới start_at không bỏ sót phiên nào mà khỏi phải duyệt cả lịch sử.
  const earliest = from.subtract({ hours: 24 });
  return tx<BlockRow[]>`
    ${visibleBlocks(tx)} and b.end_at > ${from.toString()}
      and b.start_at > ${earliest.toString()} and b.start_at < ${to.toString()}
    order by b.start_at, b.id`;
}

/** Phiên có ít nhất một phần nằm trong các ngày `from` đến `to` (tính cả hai) theo múi giờ hồ sơ. */
export async function listBlocks(tx: Tx, query: RangeQuery): Promise<BlockDTO[]> {
  return toBlocks(tx, await blockRowsBetween(tx, await queryRange(tx, query)));
}

export async function getBlock(tx: Tx, id: string): Promise<BlockDTO> {
  const [block] = await toBlocks(tx, [await blockRow(tx, id)]);
  return block;
}

async function blockRow(tx: Tx, id: string): Promise<BlockRow> {
  const [row] = await tx<BlockRow[]>`${visibleBlocks(tx)} and b.id = ${id}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/** Phiên đúng phiên bản mà người dùng đang sửa, hoặc lỗi 409 hay 404. */
async function blockAt(tx: WriteTx, id: string, version: number): Promise<BlockRow> {
  const row = await blockRow(tx, id);
  if (row.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  return row;
}

// Ghi ---------------------------------------------------------------------------

/** Không khóa Hub: khóa của beginWrite là đủ để không tạo được phiên cho người vừa bị gỡ (0013_hub_calendar.sql). */
export async function createBlock(tx: Tx, { taskId, hubTaskId, start, end }: NewBlockInput): Promise<BlockDTO> {
  const locked = await beginWrite(tx, { plan: true });
  if (taskId) {
    const status = await taskStatus(locked, taskId);
    if (!status) throw invalid({ taskId: ["Không tìm thấy task này. Hãy chọn task khác."] });
    if (status === "completed") throw new ApiError("TASK_COMPLETED", 409);
  }
  const zone = await profileZone(tx);
  const [startAt, endAt] = [instantAt(start, zone), instantAt(end, zone)];
  checkLength(startAt, endAt);
  const [{ id }] = await command((taskId
    ? tx`insert into app.time_blocks (user_id, task_id, start_at, end_at)
        values (app.actor_id(), ${taskId}, ${startAt}, ${endAt}) returning id`
    : tx`select app.add_hub_block(${hubTaskId!}, ${startAt}, ${endAt}) as id`).catch(overlapError));
  return getBlock(tx, id);
}

/**
 * Phiên khóa không đổi được giờ, kể cả khi cùng lệnh đó xin mở khóa: mở khóa phải là một lệnh riêng.
 * Phiên của task đã xong chỉ được kết thúc sớm hơn, để trả lại phần giờ còn lại. Giờ bắt đầu giữ nguyên: dời nó đi có
 * thể tạo ra một phiên tương lai cho task đã xong.
 * Gửi giờ cho phiên `displaced`, kể cả đúng giờ cũ, là yêu cầu cho nó chiếm chỗ trở lại.
 */
export async function updateBlock(
  tx: Tx,
  id: string,
  version: number,
  { start, end, locked }: BlockPatch,
): Promise<BlockDTO> {
  const before = await blockAt(await beginWrite(tx, { plan: true }), id, version);
  const zone = await profileZone(tx);
  const startAt = start ? instantAt(start, zone) : before.startAt;
  const endAt = end ? instantAt(end, zone) : before.endAt;
  // Phiên học đã lỡ mà được dời tới lúc khác thì câu trả lời cũ không còn đúng.
  const moved = startAt.getTime() !== before.startAt.getTime() || endAt.getTime() !== before.endAt.getTime();
  if (moved) {
    if (before.locked) throw new ApiError("TIME_BLOCK_LOCKED", 409);
    const endsEarlier = startAt.getTime() === before.startAt.getTime() && endAt <= before.endAt;
    if (before.taskCompleted && !endsEarlier) throw new ApiError("TASK_COMPLETED", 409);
    checkLength(startAt, endAt);
  }
  const { count } = await tx`
    update app.time_blocks set
      start_at = ${startAt},
      end_at = ${endAt},
      locked = ${locked ?? before.locked},
      placement = ${start || end ? "placed" : tx`placement`},
      origin = ${start || end ? "manual" : tx`origin`},
      ${moved && endAt.getTime() > Date.now() ? tx`outcome = null, outcome_min = null,` : tx``}
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`.catch(overlapError);
  if (!count) throw await staleOrMissing(tx, "time_blocks", id);
  return getBlock(tx, id);
}

/** Phiên khóa vẫn xóa được: khóa chỉ giữ giờ. */
export async function deleteBlock(tx: Tx, id: string, version: number): Promise<void> {
  await blockAt(await beginWrite(tx, { plan: true }), id, version);
  const { count } = await tx`
    update app.time_blocks set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "time_blocks", id);
}

function checkLength(startAt: Date, endAt: Date): void {
  const length = endAt.getTime() - startAt.getTime();
  if (length <= 0) throw invalid({ end: ["Giờ kết thúc phải sau giờ bắt đầu."] });
  if (length > MAX_BLOCK_MS) throw invalid({ end: ["Mỗi phiên dài tối đa 24 giờ."] });
}

function overlapError(error: unknown): never {
  const overlap = (error as { constraint_name?: string }).constraint_name === "time_blocks_no_overlap";
  throw overlap ? new ApiError("TIME_BLOCK_OVERLAP", 409) : error;
}

// Task đổi trạng thái hoặc bị xóa. Gọi trong cùng transaction với lệnh đổi task ------------

/** Task xong: phiên chưa bắt đầu được ẩn và nhả chỗ, trừ phiên ôn của bài. Phiên đã bắt đầu là lịch sử, giữ nguyên. */
export async function hideFutureBlocks(tx: WriteTx, taskId: string): Promise<void> {
  await tx`
    update app.time_blocks set placement = 'hidden', version = version + 1, updated_at = now()
    where task_id = ${taskId} and placement = 'placed' and start_at > now() and deleted_at is null and study_kind is distinct from 'review'`;
}

/**
 * Task mở lại: phiên ẩn về đúng giờ cũ. Giờ đó đã có phiên khác thì phiên thành `displaced`; phiên kia không đổi.
 * Không bao giờ vướng ràng buộc chồng giờ: các phiên cùng bị ẩn đã từng cùng chiếm chỗ nên không chồng nhau, và
 * khóa của beginWrite không cho phiên nào khác chen vào giữa lúc kiểm tra và lúc ghi.
 * Trả về số phiên chưa có chỗ của task, tính cả phiên còn lại từ những lần mở lại trước.
 */
export async function restoreBlocks(tx: WriteTx, taskId: string): Promise<number> {
  await tx`
    update app.time_blocks b set
      placement = case when exists (
        select 1 from app.time_blocks o
        where o.placement = 'placed' and o.deleted_at is null and o.start_at < b.end_at and o.end_at > b.start_at
      ) then 'displaced' else 'placed' end,
      version = version + 1,
      updated_at = now()
    where task_id = ${taskId} and placement = 'hidden' and deleted_at is null`;
  const [{ count }] = await tx`
    select count(*)::int as count from app.time_blocks
    where task_id = ${taskId} and placement = 'displaced' and deleted_at is null`;
  return count;
}

/** Chỉ để biết trước lệnh xóa task có đổi lịch không. */
export async function hasBlocks(tx: Tx, taskId: string): Promise<boolean> {
  const [row] = await tx`select 1 from app.time_blocks where task_id = ${taskId} and deleted_at is null limit 1`;
  return !!row;
}

/**
 * Task bị xóa: mọi phiên của nó bị xóa mềm theo, kể cả phiên đã qua, vì phiên không có task thì không mở được gì.
 * Cùng `deleted_at` với task nên sau này tìm lại được cả nhóm, nhưng khôi phục phải xét chỗ trống như `restoreBlocks`,
 * không chỉ xóa `deleted_at`: giờ cũ có thể đã có phiên khác. Trả về số phiên đã xóa.
 */
export async function deleteTaskBlocks(tx: WriteTx, taskId: string): Promise<number> {
  const { count } = await tx`
    update app.time_blocks set deleted_at = now(), version = version + 1, updated_at = now()
    where task_id = ${taskId} and deleted_at is null`;
  return count;
}

/** Môn bị xóa: sự kiện và lịch lặp vẫn còn, chỉ thôi thuộc môn đó. Gọi trong transaction xóa môn. */
export async function detachSubjectFromCalendar(tx: WriteTx, subjectId: string): Promise<void> {
  for (const table of ["calendar_events", "event_series"]) {
    await tx`
      update ${tx(`app.${table}`)} set subject_id = null, version = version + 1, updated_at = now()
      where subject_id = ${subjectId} and deleted_at is null`;
  }
}
