import { deleteTaskBlocks, hasBlocks, hideFutureBlocks, restoreBlocks } from "@/modules/calendar/service";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import type { TimeRange } from "@/shared/time/range";
import { instantAt, profileZone } from "@/shared/time/zone";
import { remainingAfterEstimate, reopenStatus, type TaskDTO, type TaskStatus, transition, type TransitionDTO } from "./domain";
import {
  type ChecklistItemPatch,
  type DueInput,
  MAX_CHECKLIST_ITEMS,
  MAX_MINUTES,
  type NewTaskInput,
  type TaskPatch,
  type TaskQuery,
} from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập, nên câu truy vấn
// không lọc owner_id.

type TaskRow = Omit<TaskDTO, "dueAt" | "completedAt"> & { dueAt: Date | null; completedAt: Date | null };

/** Cột của TaskDTO; bảng task trong câu truy vấn phải mang tên `t`. */
const columns = (tx: Tx) => tx`
  t.id, t.title, t.description, t.subject_id as "subjectId", t.priority, t.status, t.due_at as "dueAt",
  t.estimated_min as "estimatedMin", t.remaining_min as "remainingMin", t.split_allowed as "splitAllowed",
  t.progress_pct as "progressPct", t.completed_at as "completedAt", t.version,
  coalesce((
    select json_agg(json_build_object('id', c.id, 'title', c.title, 'checked', c.checked) order by c.position, c.id)
    from app.task_checklists c where c.task_id = t.id and c.deleted_at is null
  ), '[]') as checklist`;

const toTask = (row: TaskRow): TaskDTO => ({
  ...row,
  dueAt: row.dueAt?.toISOString() ?? null,
  completedAt: row.completedAt?.toISOString() ?? null,
});

// Đọc ---------------------------------------------------------------------------

/**
 * Hạn gần nhất trước, task không có hạn đứng cuối, cùng hạn thì mới tạo trước.
 * `after` là id task cuối của trang trước. Từ khóa được so như chữ thường, nên `%` và `_` không có nghĩa đặc biệt.
 * Từ khóa chỉ có dấu rời thì bỏ dấu xong là rỗng, mà chữ rỗng nằm trong mọi tên, nên coi là không khớp task nào.
 */
export async function listTasks(tx: Tx, query: TaskQuery): Promise<{ items: TaskDTO[]; nextAfter: string | null }> {
  const { inbox, overdue, subjectId, status, q, after, limit } = query;
  const sortKey = tx`coalesce(t.due_at, 'infinity'), -extract(epoch from t.created_at), t.id`;
  const rows = await tx<TaskRow[]>`
    select ${columns(tx)} from app.tasks t
    where t.deleted_at is null
      ${inbox ? tx`and t.subject_id is null and t.due_at is null` : tx``}
      ${overdue ? tx`and t.due_at < now() and t.status <> 'completed'` : tx``}
      ${subjectId ? tx`and t.subject_id = ${subjectId}` : tx``}
      ${status ? tx`and t.status in ${tx(status)}` : tx``}
      ${q ? tx`and strpos(t.search_text, app.search_key(${q})) > 0 and btrim(app.search_key(${q})) <> ''` : tx``}
      ${after ? tx`and (${sortKey}) > (select ${sortKey} from app.tasks t where t.id = ${after})` : tx``}
    order by ${sortKey}
    limit ${limit + 1}`;
  const items = rows.slice(0, limit).map(toTask);
  return { items, nextAfter: rows.length > limit ? items[limit - 1].id : null };
}

export type DueSummary = {
  today: { done: number; total: number };
  week: { done: number; total: number };
  overdueCount: number;
  upcomingCount: number;
  upcoming: TaskDTO[];
};

/**
 * Số liệu theo hạn cho Dashboard. `today` và `week` đếm mọi task có hạn trong khoảng, xong hay chưa; task không có hạn
 * không vào số nào. `now` chia task chưa xong thành quá hạn và sắp đến hạn (trước `soon`), nên không task nào nằm ở
 * cả hai. `upcoming` là `limit` task sắp đến hạn gần nhất.
 */
export async function dueSummary(
  tx: Tx,
  range: { now: Temporal.Instant; today: TimeRange; week: TimeRange; soon: Temporal.Instant; limit: number },
): Promise<DueSummary> {
  const { now, today, week, soon, limit } = range;
  const within = ({ from, to }: TimeRange) => tx`(due_at >= ${from.toString()} and due_at < ${to.toString()})`;
  const [counts] = await tx`
    select
      count(*) filter (where ${within(today)})::int as today,
      count(*) filter (where ${within(today)} and status = 'completed')::int as "todayDone",
      count(*) filter (where ${within(week)})::int as week,
      count(*) filter (where ${within(week)} and status = 'completed')::int as "weekDone",
      count(*) filter (where status <> 'completed' and due_at < ${now.toString()})::int as overdue,
      count(*) filter (where status <> 'completed' and ${within({ from: now, to: soon })})::int as upcoming
    from app.tasks where deleted_at is null and due_at is not null`;
  const rows = await tx<TaskRow[]>`
    select ${columns(tx)} from app.tasks t
    where t.deleted_at is null and t.status <> 'completed' and ${within({ from: now, to: soon })}
    order by t.due_at, t.id limit ${limit}`;
  return {
    today: { done: counts.todayDone, total: counts.today },
    week: { done: counts.weekDone, total: counts.week },
    overdueCount: counts.overdue,
    upcomingCount: counts.upcoming,
    upcoming: rows.map(toTask),
  };
}

/** Số task đã xong và tổng số của từng môn có task. */
export const subjectProgress = (tx: Tx) => tx<{ subjectId: string; done: number; total: number }[]>`
  select subject_id as "subjectId", count(*) filter (where status = 'completed')::int as done, count(*)::int as total
  from app.tasks where deleted_at is null and subject_id is not null group by subject_id`;

export async function getTask(tx: Tx, id: string): Promise<TaskDTO> {
  return toTask(await taskRow(tx, id));
}

async function taskRow(tx: Tx, id: string): Promise<TaskRow> {
  const [row] = await tx<TaskRow[]>`select ${columns(tx)} from app.tasks t where t.id = ${id} and t.deleted_at is null`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/** Task đúng phiên bản mà người dùng đang sửa, hoặc lỗi 409 hay 404. */
async function taskAt(tx: Tx, id: string, version: number): Promise<TaskRow> {
  const row = await taskRow(tx, id);
  if (row.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  return row;
}

/** Trạng thái của task còn sống, hoặc undefined. Phiên làm việc dùng để biết có được xếp giờ không. */
export async function taskStatus(tx: WriteTx, id: string): Promise<TaskStatus | undefined> {
  const [task] = await tx<{ status: TaskStatus }[]>`select status from app.tasks where id = ${id} and deleted_at is null`;
  return task?.status;
}

/** Thiếu giờ thì hạn là 23:59 của ngày đó. */
export async function dueInstant(tx: Tx, { date, time = "23:59" }: DueInput): Promise<Date> {
  return instantAt({ date, time }, await profileZone(tx));
}

// Ghi ---------------------------------------------------------------------------

export async function createTask(tx: Tx, input: NewTaskInput): Promise<TaskDTO> {
  const { title, description = null, subjectId = null, priority = "medium", due, splitAllowed = true } = input;
  const estimate = input.estimatedMin ?? null;
  const locked = await beginWrite(tx, { plan: estimate !== null || !!due });
  if (subjectId) await existingSubject(locked, subjectId);
  const dueAt = due ? await dueInstant(tx, due) : null;
  const [row] = await tx<TaskRow[]>`
    insert into app.tasks as t
      (owner_id, title, description, subject_id, priority, due_at, estimated_min, remaining_min, split_allowed)
    values (app.actor_id(), ${title}, ${description}, ${subjectId}, ${priority}, ${dueAt}, ${estimate}, ${estimate},
      ${splitAllowed})
    returning ${columns(tx)}`;
  return toTask(row);
}

/**
 * Task được đọc trước beginWrite để biết lệnh có đổi lịch không. Vẫn an toàn: mọi lệnh ghi đều tăng `version`,
 * nên câu UPDATE có so phiên bản chỉ trúng khi dòng chưa đổi kể từ lúc đọc.
 */
export async function updateTask(tx: Tx, id: string, version: number, input: TaskPatch): Promise<TaskDTO> {
  const before = await taskAt(tx, id, version);
  const { due, remainingMin, ...given } = input;
  const next = { ...before, ...defined(given) };
  if (due !== undefined) next.dueAt = due && (await dueInstant(tx, due));
  if (given.estimatedMin !== undefined) {
    const prev = { estimated: before.estimatedMin, remaining: before.remainingMin };
    next.remainingMin = remainingAfterEstimate(prev, given.estimatedMin);
  }
  if (remainingMin !== undefined) {
    if (next.estimatedMin === null) throw invalid({ remainingMin: ["Nhập ước lượng trước khi nhập thời gian còn lại."] });
    next.remainingMin = remainingMin;
  }
  if (next.remainingMin !== null && next.remainingMin > MAX_MINUTES) {
    throw invalid({ estimatedMin: [`Thời gian còn lại sẽ vượt quá ${MAX_MINUTES} phút.`] });
  }

  const plan =
    next.dueAt?.getTime() !== before.dueAt?.getTime() ||
    next.estimatedMin !== before.estimatedMin ||
    next.remainingMin !== before.remainingMin ||
    next.priority !== before.priority ||
    next.splitAllowed !== before.splitAllowed;
  const locked = await beginWrite(tx, { plan });
  if (given.subjectId) await existingSubject(locked, given.subjectId);
  const [row] = await tx<TaskRow[]>`
    update app.tasks t set
      title = ${next.title},
      description = ${next.description},
      subject_id = ${next.subjectId},
      priority = ${next.priority},
      due_at = ${next.dueAt},
      estimated_min = ${next.estimatedMin},
      remaining_min = ${next.remainingMin},
      split_allowed = ${next.splitAllowed},
      progress_pct = ${next.progressPct},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${columns(tx)}`;
  if (!row) throw await staleOrMissing(tx, "tasks", id);
  return toTask(row);
}

const defined = <T extends object>(input: T) =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

/** Không đụng tới tiến độ và thời gian còn lại, nên mở lại là có đúng số cũ. Phiên làm việc ẩn hoặc hiện theo. */
export async function transitionTask(tx: Tx, id: string, version: number, to: TaskStatus): Promise<TransitionDTO> {
  const locked = await beginWrite(tx, { plan: true });
  const before = await taskAt(tx, id, version);
  if (!transition(before.status, to)) throw new ApiError("INVALID_TRANSITION", 409);
  const status = before.status === "completed" ? reopenStatus(before.progressPct) : to;
  const [row] = await tx<TaskRow[]>`
    update app.tasks t set
      status = ${status},
      completed_at = ${status === "completed" ? tx`now()` : null},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${columns(tx)}`;
  if (!row) throw await staleOrMissing(tx, "tasks", id);
  if (status === "completed") await hideFutureBlocks(locked, id);
  const displacedBlocks = before.status === "completed" ? await restoreBlocks(locked, id) : 0;
  return { ...toTask(row), displacedBlocks };
}

/** Checklist giữ nguyên: chỉ tới được nó qua task còn sống. Phiên làm việc bị xóa theo, để không giữ chỗ trên lịch. */
export async function deleteTask(tx: Tx, id: string, version: number): Promise<void> {
  const { estimatedMin, dueAt } = await taskAt(tx, id, version);
  const plan = estimatedMin !== null || dueAt !== null || (await hasBlocks(tx, id));
  const locked = await beginWrite(tx, { plan });
  const { count } = await tx`
    update app.tasks set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "tasks", id);
  // Phiên vừa được thêm sau lúc xem: `plan_rev` chưa tăng, nên để người dùng tải lại rồi quyết định.
  if ((await deleteTaskBlocks(locked, id)) && !plan) throw new ApiError("VERSION_CONFLICT", 409);
}

/**
 * Một phiên học vừa xong: trừ `minutes` vào thời gian còn lại, không xuống dưới 0. Trả đúng số đã trừ; task đã xóa hay chưa có
 * ước lượng thì là 0. Số có đổi thì tăng plan_rev, nên người gọi dùng `beginWrite` với `plan: false`.
 */
export async function takeMinutes(tx: WriteTx, id: string, minutes: number): Promise<number> {
  const [task] = await tx`select remaining_min as left from app.tasks where id = ${id} and deleted_at is null`;
  const taken = Math.min(task?.left ?? 0, minutes);
  if (taken) await addRemaining(tx, id, -taken);
  return taken;
}

/**
 * Trả lại số mà `takeMinutes` đã trừ, cho cả task đã xóa. Không bao giờ đưa thời gian còn lại lên trên ước lượng, vì ước lượng có
 * thể đã đổi hay nhập lại từ lúc trừ; cũng không bao giờ làm nó giảm.
 */
export async function giveBackMinutes(tx: WriteTx, id: string | null, minutes: number): Promise<void> {
  if (id && minutes) await addRemaining(tx, id, minutes);
}

async function addRemaining(tx: WriteTx, id: string, minutes: number): Promise<void> {
  const next = minutes < 0 ? tx`remaining_min + ${minutes}` : tx`greatest(remaining_min, least(estimated_min, remaining_min + ${minutes}))`;
  const { count } = await tx`
    update app.tasks set remaining_min = ${next}, version = version + 1, updated_at = now() where id = ${id} and remaining_min <> ${next}`;
  if (count) await beginWrite(tx, { plan: true });
}

/** Môn bị xóa: task của môn vẫn còn, chỉ thôi thuộc môn đó. Gọi trong transaction xóa môn. */
export async function detachSubject(tx: WriteTx, subjectId: string): Promise<void> {
  await tx`
    update app.tasks set subject_id = null, version = version + 1, updated_at = now()
    where subject_id = ${subjectId} and deleted_at is null`;
}

// Checklist ---------------------------------------------------------------------
//
// Phiên bản: lệnh checklist KHÔNG cần If-Match, nên tick nhanh hai mục không tự gây xung đột. An toàn vì mỗi lệnh
// chỉ đụng một mục và mang giá trị muốn có; hai nơi cùng sửa một mục thì lệnh đến sau thắng. Mỗi lệnh vẫn tăng
// version của task và trả về cả task, để thiết bị khác đang sửa task theo bản cũ biết mà tải lại.

export async function addChecklistItem(tx: Tx, taskId: string, title: string): Promise<TaskDTO> {
  const locked = await beginChecklistWrite(tx, taskId);
  const [{ count, position }] = await locked`
    select count(*)::int as count, coalesce(max(position) + 1, 0) as position
    from app.task_checklists where task_id = ${taskId} and deleted_at is null`;
  if (count >= MAX_CHECKLIST_ITEMS) throw invalid({ _: [`Mỗi task có tối đa ${MAX_CHECKLIST_ITEMS} mục.`] });
  await locked`insert into app.task_checklists (task_id, title, position) values (${taskId}, ${title}, ${position})`;
  return getTask(tx, taskId);
}

export async function updateChecklistItem(
  tx: Tx,
  taskId: string,
  itemId: string,
  { title, checked }: ChecklistItemPatch,
): Promise<TaskDTO> {
  const locked = await beginChecklistWrite(tx, taskId);
  const { count } = await locked`
    update app.task_checklists set
      title = ${title ?? tx`title`},
      checked = ${checked ?? tx`checked`},
      version = version + 1,
      updated_at = now()
    where id = ${itemId} and task_id = ${taskId} and deleted_at is null`;
  if (!count) throw new ApiError("NOT_FOUND", 404);
  return getTask(tx, taskId);
}

export async function removeChecklistItem(tx: Tx, taskId: string, itemId: string): Promise<TaskDTO> {
  const locked = await beginChecklistWrite(tx, taskId);
  const { count } = await locked`
    update app.task_checklists set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${itemId} and task_id = ${taskId} and deleted_at is null`;
  if (!count) throw new ApiError("NOT_FOUND", 404);
  return getTask(tx, taskId);
}

/** Checklist không đổi lịch. Lỗi ở bước sau hoàn tác cả lần tăng version này. */
async function beginChecklistWrite(tx: Tx, taskId: string): Promise<WriteTx> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await locked`
    update app.tasks set version = version + 1, updated_at = now() where id = ${taskId} and deleted_at is null`;
  if (!count) throw new ApiError("NOT_FOUND", 404);
  return locked;
}
