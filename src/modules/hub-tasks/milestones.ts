import type postgres from "postgres";
import { command } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { MilestoneDTO } from "./domain";
import type { MilestonePatch, NewMilestoneInput } from "./schema";

async function readMilestones(tx: Tx, by: { hubId: string } | { id: string }): Promise<MilestoneDTO[]> {
  const rows = await tx`
    select id, title, due_on::text as "dueOn", done_at as "doneAt", version from app.milestones
    where ${"id" in by ? tx`id = ${by.id}` : tx`hub_id = ${by.hubId}`} order by due_on, created_at, id`;
  return rows.map((row) => ({ ...row, doneAt: row.doneAt?.toISOString() ?? null }) as MilestoneDTO);
}

/** Chỉ gọi khi đã biết người gọi thấy Hub. */
export const listMilestones = (tx: Tx, hubId: string) => readMilestones(tx, { hubId });

async function oneMilestone(tx: Tx, id: string): Promise<MilestoneDTO> {
  const [milestone] = await readMilestones(tx, { id });
  if (!milestone) throw new ApiError("NOT_FOUND", 404);
  return milestone;
}

export async function createMilestone(tx: Tx, hubId: string, { title, dueOn }: NewMilestoneInput): Promise<MilestoneDTO> {
  const [{ id }] = await command(tx`select app.create_milestone(${hubId}, ${title}, ${dueOn}) as id`);
  return oneMilestone(tx, id);
}

export async function updateMilestone(tx: Tx, id: string, version: number, { title, dueOn, done }: MilestonePatch): Promise<MilestoneDTO> {
  const patch = tx.json({ title, due_on: dueOn } as postgres.JSONValue);
  await command(tx`select app.edit_milestone(${id}, ${version}, ${patch}, ${done ?? null})`);
  return oneMilestone(tx, id);
}

export async function deleteMilestone(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.delete_milestone(${id}, ${version})`);
}
