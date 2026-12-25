import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";
import { ApiError } from "@/shared/http/errors";
import type { ProfilePatch } from "./schema";

export type ProfileDTO = { displayName: string; timezone: string; weekStart: number; version: number };

export async function getProfile(tx: Tx): Promise<ProfileDTO> {
  const [profile] = await tx<ProfileDTO[]>`
    select display_name as "displayName", timezone, week_start as "weekStart", version
    from app.profiles where id = app.actor_id()`;
  if (!profile) throw new ApiError("NOT_FOUND", 404);
  return profile;
}

export async function updateProfile(tx: Tx, version: number, input: ProfilePatch): Promise<ProfileDTO> {
  const before = await getProfile(tx);
  const next = {
    displayName: input.displayName ?? before.displayName,
    timezone: input.timezone ?? before.timezone,
    weekStart: input.weekStart ?? before.weekStart,
  };
  // Đổi múi giờ là đổi ranh giới của ngày, nên đề xuất xếp lịch đang chờ không còn đúng.
  await beginWrite(tx, { plan: next.timezone !== before.timezone });
  const [profile] = await tx<ProfileDTO[]>`
    update app.profiles
    set display_name = ${next.displayName}, timezone = ${next.timezone}, week_start = ${next.weekStart},
        version = version + 1, updated_at = now()
    where id = app.actor_id() and version = ${version}
    returning display_name as "displayName", timezone, week_start as "weekStart", version`;
  if (!profile) throw new ApiError("VERSION_CONFLICT", 409);
  return profile;
}
