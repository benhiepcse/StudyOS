import type postgres from "postgres";
import { command } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { LabelDTO } from "./domain";
import type { LabelPatch, NewLabelInput } from "./schema";

/** Chỉ gọi khi đã biết người gọi thấy Hub. */
export async function listLabels(tx: Tx, hubId: string): Promise<LabelDTO[]> {
  return [...(await tx<LabelDTO[]>`select id, name, color, version from app.hub_labels where hub_id = ${hubId} order by lower(name), id`)];
}

async function oneLabel(tx: Tx, id: string): Promise<LabelDTO> {
  const [label] = await tx<LabelDTO[]>`select id, name, color, version from app.hub_labels where id = ${id}`;
  if (!label) throw new ApiError("NOT_FOUND", 404);
  return label;
}

export async function createLabel(tx: Tx, hubId: string, { name, color }: NewLabelInput): Promise<LabelDTO> {
  const [{ id }] = await command(tx`select app.create_hub_label(${hubId}, ${name}, ${color}) as id`);
  return oneLabel(tx, id);
}

export async function updateLabel(tx: Tx, id: string, version: number, patch: LabelPatch): Promise<LabelDTO> {
  await command(tx`select app.edit_hub_label(${id}, ${version}, ${tx.json(patch as postgres.JSONValue)})`);
  return oneLabel(tx, id);
}

export async function deleteLabel(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.delete_hub_label(${id}, ${version})`);
}
