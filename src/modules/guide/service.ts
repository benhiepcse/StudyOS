import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";
import { ApiError } from "@/shared/http/errors";
import { articleOf, type ProgressDTO } from "./domain";
import type { ProgressInput } from "./schema";

export async function listProgress(tx: Tx): Promise<ProgressDTO[]> {
  return [...await tx<ProgressDTO[]>`select guide_id as "guideId", guide_version as version, step, status from app.guide_progress order by guide_id`];
}

/** Đã xem hết một lần thì xem lại không làm mất dấu "Đã xem". */
export async function saveProgress(tx: Tx, id: string, { version, step, status }: ProgressInput): Promise<ProgressDTO> {
  if (!articleOf(id)?.tour) throw new ApiError("NOT_FOUND", 404);
  await beginWrite(tx, { plan: false });
  const [row] = await tx<ProgressDTO[]>`
    insert into app.guide_progress as p (user_id, guide_id, guide_version, step, status)
    values (app.actor_id(), ${id}, ${version}, ${step}, ${status})
    on conflict (user_id, guide_id) do update set
      status = case when p.status = 'completed' and p.guide_version = excluded.guide_version then p.status else excluded.status end,
      guide_version = excluded.guide_version, step = excluded.step, updated_at = now()
    returning guide_id as "guideId", guide_version as version, step, status`;
  return row!;
}
