import { command, readActivity, visibleHub } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import { readComments } from "./comments";
import type { ChecklistItemDTO, DocsDTO, HubTaskDetailDTO, LinkDTO } from "./domain";
import { readFiles } from "./file-service";
import type { HubChecklistPatch, NewLinkInput } from "./schema";
import { oneTask } from "./service";

const HISTORY = 50;

/** Task trong thùng rác không mở được. */
export async function getHubTask(tx: Tx, id: string): Promise<HubTaskDetailDTO> {
  const task = await oneTask(tx, id);
  const [{ hubId }] = await tx<{ hubId: string }[]>`select hub_id as "hubId" from app.hub_tasks where id = ${id}`;
  return {
    ...task,
    hubId,
    checklist: await readItems(tx, { taskId: id }),
    links: await readLinks(tx, { taskId: id }),
    files: await readFiles(tx, { taskId: id }),
    comments: await readComments(tx, { taskId: id }),
    history: await readActivity(tx, hubId, { taskId: id, limit: HISTORY }),
  };
}

type By = { taskId: string } | { id: string };

async function readItems(tx: Tx, by: By): Promise<ChecklistItemDTO[]> {
  return [...(await tx<ChecklistItemDTO[]>`
    select id, title, done from app.hub_checklist where ${"id" in by ? tx`id = ${by.id}` : tx`task_id = ${by.taskId}`} order by rank`)];
}

async function readLinks(tx: Tx, by: By | { hubId: string }): Promise<LinkDTO[]> {
  const rows = await tx`
    select id, url, title, created_at as "createdAt" from app.hub_task_links
    where ${"id" in by ? tx`id = ${by.id}` : "hubId" in by ? tx`hub_id = ${by.hubId} and task_id is null` : tx`task_id = ${by.taskId}`} order by hub_task_links.created_at, id`;
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }) as LinkDTO);
}

function only<T>([row]: T[]): T {
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

export async function addLink(tx: Tx, taskId: string, { url, title }: NewLinkInput): Promise<LinkDTO> {
  const [{ id }] = await command(tx`select app.add_hub_link(${taskId}, ${url}, ${title}) as id`);
  return only(await readLinks(tx, { id }));
}

/** Link chung của cả Hub. */
export async function pinLink(tx: Tx, hubId: string, { url, title }: NewLinkInput): Promise<LinkDTO> {
  const [{ id }] = await command(tx`select app.pin_hub_link(${hubId}, ${url}, ${title}) as id`);
  return only(await readLinks(tx, { id }));
}

export async function getDocs(tx: Tx, hubId: string): Promise<DocsDTO> {
  await visibleHub(tx, hubId);
  const [{ used }] = await tx<{ used: number }[]>`select coalesce(sum(size), 0)::int as used from app.hub_files where hub_id = ${hubId}`;
  return { links: await readLinks(tx, { hubId }), files: await readFiles(tx, { hubId }), used };
}

export async function removeLink(tx: Tx, id: string): Promise<void> {
  await command(tx`select app.remove_hub_link(${id})`);
}

export async function addItem(tx: Tx, taskId: string, title: string): Promise<ChecklistItemDTO> {
  const [{ id }] = await command(tx`select app.add_hub_checklist_item(${taskId}, ${title}) as id`);
  return only(await readItems(tx, { id }));
}

/** Không cần phiên bản: lệnh nói rõ giá trị muốn có, nên gửi lại hay gửi chồng nhau đều ra cùng kết quả. */
export async function updateItem(tx: Tx, id: string, { title, done, before }: HubChecklistPatch): Promise<ChecklistItemDTO> {
  await command(tx`
    select app.edit_hub_checklist_item(${id}, ${title ?? null}, ${done ?? null}, ${before !== undefined}, ${before ?? null})`);
  return only(await readItems(tx, { id }));
}

export async function removeItem(tx: Tx, id: string): Promise<void> {
  await command(tx`select app.remove_hub_checklist_item(${id})`);
}
