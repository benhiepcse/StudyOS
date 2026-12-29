import type postgres from "postgres";
import { command, visibleHub } from "@/modules/hubs/service";
import { dueInstant } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { ApiError, invalid } from "@/shared/http/errors";
import type { TimeRange } from "@/shared/time/range";
import { addDays } from "@/shared/time/local";
import { instantAt, profileZone } from "@/shared/time/zone";
import type { HubTaskDTO, SprintDTO, TrashedTaskDTO, WorkDTO } from "./domain";
import { listLabels } from "./labels";
import { listMilestones } from "./milestones";
import type { HubTaskPatch, MoveInput, NewHubTaskInput, NewSprintInput, RetroInput, SprintPatch } from "./schema";

// Luật nằm trong 0010_hub_tasks.sql: mỗi lệnh là một hàm database tự khóa Hub, kiểm tra quyền, ghi nhật ký và báo cho mọi
// thành viên. Ở đây chỉ đọc và gọi, nên không gọi beginWrite.

// Đọc ---------------------------------------------------------------------------

type Children = "assignees" | "labelIds" | "partsDone" | "partsTotal" | "waitsFor" | "openDeps" | "linkCount" | "fileCount" | "commentCount";
type Moments = "dueAt" | "plannedStartAt" | "plannedEndAt" | "completedAt";
type TaskRow = Omit<HubTaskDTO, Moments | "createdAt" | Children> & Record<Moments, Date | null> & { createdAt: Date };

/**
 * Task còn sống của một Hub, hoặc đúng một task. `within`: chỉ task có hạn hoặc khoảng dự kiến chạm vào đó. Mỗi bảng con một câu, gộp theo task, rồi ghép ở đây. Ghép bằng JOIN thì khi số
 * liệu thống kê của Postgres còn cũ, nó gộp lại cả bảng cho từng task: một Hub 1000 task mất 2 giây.
 */
export async function readTasks(tx: Tx, by: { hubId: string; within?: TimeRange } | { id: string }): Promise<HubTaskDTO[]> {
  const scope = "id" in by ? tx`task_id = ${by.id}` : tx`hub_id = ${by.hubId}`;
  const touching = ({ from, to }: TimeRange) => tx`and (due_at >= ${from.toString()} and due_at < ${to.toString()}
    or planned_start_at < ${to.toString()} and planned_end_at > ${from.toString()})`;
  type Child<T> = ({ taskId: string } & T)[];
  const [rows, assignees, labels, items, deps, links, files, comments] = await Promise.all([
    tx<TaskRow[]>`
      select id, title, description, priority, status, blocked_reason as "blockedReason", sprint_id as "sprintId", due_at as "dueAt",
        estimated_min as "estimatedMin", planned_start_at as "plannedStartAt", planned_end_at as "plannedEndAt", points, needs_reassignment as "needsReassignment", created_by as "createdBy",
        created_at as "createdAt", completed_at as "completedAt", version
      from app.hub_tasks where deleted_at is null and ${"id" in by ? tx`id = ${by.id}` : tx`hub_id = ${by.hubId} ${by.within ? touching(by.within) : tx``}`} order by rank, id`,
    tx<Child<{ list: HubTaskDTO["assignees"] }>>`
      select task_id as "taskId", json_agg(json_build_object('userId', user_id, 'isPrimary', is_primary, 'done', done)
        order by is_primary desc, assigned_at, user_id) as list
      from app.hub_assignments where withdrawn_at is null and ${scope} group by task_id`,
    tx<Child<{ ids: string[] }>>`
      select task_id as "taskId", array_agg(label_id order by label_id) as ids from app.hub_task_labels where ${scope} group by task_id`,
    tx<Child<{ total: number; done: number }>>`
      select task_id as "taskId", count(*)::int as total, (count(*) filter (where done))::int as done
      from app.hub_checklist where ${scope} group by task_id`,
    tx<Child<{ ids: string[]; open: number }>>`
      select task_id as "taskId", array_agg(waits_for order by waits_for) as ids, (count(*) filter (where open))::int as open
      from (select d.task_id, d.hub_id, d.waits_for, t.status <> 'done' as open
        from app.hub_task_deps d join app.hub_tasks t on t.id = d.waits_for where t.deleted_at is null) x
      where ${scope} group by task_id`,
    tx<Child<{ total: number }>>`select task_id as "taskId", count(*)::int as total from app.hub_task_links where ${scope} group by task_id`,
    tx<Child<{ total: number }>>`select task_id as "taskId", count(*)::int as total from app.hub_files where ${scope} group by task_id`,
    tx<Child<{ total: number }>>`
      select task_id as "taskId", count(*)::int as total from app.hub_comments where deleted_at is null and ${scope} group by task_id`,
  ]);
  const byTask = <T extends { taskId: string }>(list: T[]) => new Map(list.map((one) => [one.taskId, one]));
  const [people, tags, parts, waits, urls, docs, said] = [byTask(assignees), byTask(labels), byTask(items), byTask(deps), byTask(links), byTask(files), byTask(comments)];
  return rows.map((row) => ({
    ...row,
    dueAt: row.dueAt?.toISOString() ?? null,
    plannedStartAt: row.plannedStartAt?.toISOString() ?? null,
    plannedEndAt: row.plannedEndAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    assignees: people.get(row.id)?.list ?? [],
    labelIds: tags.get(row.id)?.ids ?? [],
    partsDone: parts.get(row.id)?.done ?? 0,
    partsTotal: parts.get(row.id)?.total ?? 0,
    waitsFor: waits.get(row.id)?.ids ?? [],
    openDeps: waits.get(row.id)?.open ?? 0,
    linkCount: urls.get(row.id)?.total ?? 0,
    fileCount: docs.get(row.id)?.total ?? 0,
    commentCount: said.get(row.id)?.total ?? 0,
  }));
}

export async function readSprints(tx: Tx, by: { hubId: string; active?: boolean } | { id: string }): Promise<SprintDTO[]> {
  const rows = await tx`
    select id, name, goal, start_on::text as "startOn", end_on::text as "endOn", state, started_at as "startedAt",
      completed_at as "completedAt", summary, retro, created_at as "createdAt", version
    from app.sprints where ${"id" in by ? tx`id = ${by.id}` : tx`hub_id = ${by.hubId} ${by.active ? tx`and state = 'active'` : tx``}`}
    order by start_on, sprints.created_at, id`;
  return rows.map((row) => ({
    ...row,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }) as SprintDTO);
}

/** Mọi màn hình của Hub đọc từ đây. */
export async function getWork(tx: Tx, hubId: string): Promise<WorkDTO> {
  await visibleHub(tx, hubId);
  return {
    tasks: await readTasks(tx, { hubId }), sprints: await readSprints(tx, { hubId }),
    labels: await listLabels(tx, hubId), milestones: await listMilestones(tx, hubId),
  };
}

/** Mới xóa trước. Quá 30 ngày thì không còn, dù job chưa chạy. shortcut: chỉ 200 task mới xóa nhất, chưa chia trang. */
export async function listTrash(tx: Tx, hubId: string): Promise<TrashedTaskDTO[]> {
  await visibleHub(tx, hubId);
  const rows = await tx`
    select id, title, status, deleted_at as "deletedAt", deleted_at + interval '720 hours' as "purgeAfter"
    from app.hub_tasks where hub_id = ${hubId} and deleted_at > now() - interval '720 hours'
    order by deleted_at desc, id limit 200`;
  return rows.map((row) => ({
    ...row, deletedAt: row.deletedAt.toISOString(), purgeAfter: row.purgeAfter.toISOString(),
  }) as TrashedTaskDTO);
}

export async function oneTask(tx: Tx, id: string): Promise<HubTaskDTO> {
  const [task] = await readTasks(tx, { id });
  if (!task) throw new ApiError("NOT_FOUND", 404);
  return task;
}

async function oneSprint(tx: Tx, id: string): Promise<SprintDTO> {
  const [sprint] = await readSprints(tx, { id });
  if (!sprint) throw new ApiError("NOT_FOUND", 404);
  return sprint;
}

// Task --------------------------------------------------------------------------

/** Tên trường của API → tên cột. Trường không gửi thì không có khóa, nên database giữ nguyên. */
async function taskColumns(tx: Tx, input: HubTaskPatch) {
  const { title, description, priority, due, planned, estimatedMin, points, blockedReason } = input;
  const dueAt = due && (await dueInstant(tx, due)).toISOString();
  // JSON bỏ các khóa undefined.
  return {
    title, description, priority, due_at: dueAt, estimated_min: estimatedMin, points, blocked_reason: blockedReason,
    ...(planned !== undefined && (await plannedColumns(tx, planned))),
  } as postgres.JSONValue;
}

const MAX_PLANNED_DAYS = 31;
const MAX_PLANNED_MS = 745 * 3_600_000; // trùng CHECK trong 0014_hub_insight.sql: 31 ngày có một đêm lùi đồng hồ một giờ

async function plannedColumns(tx: Tx, planned: NonNullable<HubTaskPatch["planned"]> | null) {
  if (!planned) return { planned_start_at: null, planned_end_at: null };
  const zone = await profileZone(tx);
  const [start, end] = [instantAt(planned.start, zone), instantAt(planned.end, zone)];
  const length = end.getTime() - start.getTime();
  if (length <= 0) throw invalid({ "planned.end": ["Ngày dự kiến kết thúc phải sau lúc bắt đầu."] });
  // So ngày giờ trên lịch, vì 31 ngày có thể dài 743 hay 745 giờ. Hai chuỗi cùng dạng nên so sánh được theo thứ tự.
  const latest = `${addDays(planned.start.date, MAX_PLANNED_DAYS)}T${planned.start.time}`;
  if (`${planned.end.date}T${planned.end.time}` > latest || length > MAX_PLANNED_MS) throw invalid({ "planned.end": ["Khoảng dự kiến dài tối đa 31 ngày."] });
  return { planned_start_at: start.toISOString(), planned_end_at: end.toISOString() };
}
const people = (tx: Tx, assignees: HubTaskPatch["assignees"]) =>
  tx`${assignees?.map(({ userId }) => userId) ?? null}::uuid[], ${assignees?.find(({ isPrimary }) => isPrimary)?.userId ?? null}::uuid`;

export async function createHubTask(tx: Tx, hubId: string, { sprintId = null, ...input }: NewHubTaskInput): Promise<HubTaskDTO> {
  const [{ id }] = await command(tx`
    select app.create_hub_task(${hubId}, ${tx.json(await taskColumns(tx, input))}, ${sprintId}, ${people(tx, input.assignees)}) as id`);
  return oneTask(tx, id);
}

export async function updateHubTask(tx: Tx, id: string, version: number, input: HubTaskPatch): Promise<HubTaskDTO> {
  await command(tx`select app.edit_hub_task(${id}, ${version}, ${tx.json(await taskColumns(tx, input))}, ${people(tx, input.assignees)})`);
  return oneTask(tx, id);
}

/** Không cần phiên bản: lệnh nói rõ nơi muốn đến, và database cho các lệnh của một Hub chạy lần lượt. */
export async function moveHubTask(tx: Tx, id: string, { status, sprintId, before }: MoveInput): Promise<HubTaskDTO> {
  await command(tx`
    select app.move_hub_task(${id}, ${status ?? null}, ${sprintId !== undefined}, ${sprintId ?? null}, ${before !== undefined}, ${before ?? null})`);
  return oneTask(tx, id);
}

export async function setPart(tx: Tx, id: string, done: boolean): Promise<HubTaskDTO> {
  await command(tx`select app.set_hub_task_part(${id}, ${done})`);
  return oneTask(tx, id);
}

export async function setTaskLabels(tx: Tx, taskId: string, version: number, labelIds: string[]): Promise<HubTaskDTO> {
  await command(tx`select app.set_hub_task_labels(${taskId}, ${version}, ${labelIds}::uuid[])`);
  return oneTask(tx, taskId);
}

export async function deleteHubTask(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.delete_hub_task(${id}, ${version})`);
}

export async function restoreHubTask(tx: Tx, id: string): Promise<HubTaskDTO> {
  await command(tx`select app.restore_hub_task(${id})`);
  return oneTask(tx, id);
}

// Sprint ------------------------------------------------------------------------

export async function createSprint(tx: Tx, hubId: string, { name, goal = null, startOn, endOn }: NewSprintInput): Promise<SprintDTO> {
  const [{ id }] = await command(tx`select app.create_sprint(${hubId}, ${name}, ${goal}, ${startOn}, ${endOn}) as id`);
  return oneSprint(tx, id);
}

export async function updateSprint(tx: Tx, id: string, version: number, { name, goal, startOn, endOn }: SprintPatch): Promise<SprintDTO> {
  const patch = tx.json({ name, goal, start_on: startOn, end_on: endOn } as postgres.JSONValue);
  await command(tx`select app.edit_sprint(${id}, ${version}, ${patch})`);
  return oneSprint(tx, id);
}

export async function startSprint(tx: Tx, id: string): Promise<SprintDTO> {
  await command(tx`select app.run_sprint(${id}, false)`);
  return oneSprint(tx, id);
}

export async function reopenSprint(tx: Tx, id: string): Promise<SprintDTO> {
  await command(tx`select app.run_sprint(${id}, true)`);
  return oneSprint(tx, id);
}

export async function completeSprint(tx: Tx, id: string, moveTo: string | null): Promise<SprintDTO> {
  await command(tx`select app.complete_sprint(${id}, ${moveTo})`);
  return oneSprint(tx, id);
}

export async function deleteSprint(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.delete_sprint(${id}, ${version})`);
}

export async function saveRetro(tx: Tx, id: string, version: number, retro: RetroInput): Promise<SprintDTO> {
  await command(tx`select app.set_sprint_retro(${id}, ${version}, ${tx.json(retro)})`);
  return oneSprint(tx, id);
}
