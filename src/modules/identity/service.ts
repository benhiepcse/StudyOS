import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";
import { ApiError } from "@/shared/http/errors";
import { type Pomodoro, type ProfilePatch, type QuietHours, readSettings, type Reminders } from "./schema";

export type ProfileDTO = {
  displayName: string;
  timezone: string;
  weekStart: number;
  /** Nhắc hạn. Luôn đủ bốn loại, chưa đặt thì là mặc định. `before`: số phút trước hạn, lớn trước. */
  reminders: Reminders;
  /** null là không có giờ yên lặng. */
  quietHours: QuietHours | null;
  /** Dùng cho phiên Pomodoro bắt đầu sau đó; phiên đang chạy giữ số cũ. */
  pomodoro: Pomodoro;
  version: number;
};

type ProfileRow = Pick<ProfileDTO, "displayName" | "timezone" | "weekStart" | "version"> & { settings: Record<string, unknown>; quiet: unknown };
const columns = (tx: Tx) => tx`
  display_name as "displayName", timezone, week_start as "weekStart", version, settings, quiet_hours as quiet`;
const toProfile = ({ settings, quiet, version, ...row }: ProfileRow): ProfileDTO => ({ ...row, ...readSettings(settings, quiet), version });

export async function getProfile(tx: Tx): Promise<ProfileDTO> {
  const [profile] = await tx<ProfileRow[]>`select ${columns(tx)} from app.profiles where id = app.actor_id()`;
  if (!profile) throw new ApiError("NOT_FOUND", 404);
  return toProfile(profile);
}

export async function updateProfile(tx: Tx, version: number, input: ProfilePatch): Promise<ProfileDTO> {
  const before = await getProfile(tx);
  const next = { ...before, ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) } as ProfileDTO;
  // Chỉ lưu phần người dùng đã đặt: phần còn lại đi theo mặc định của app.
  const reminders = input.reminders && Object.fromEntries(Object.entries(input.reminders).filter(([, value]) => value));
  const quiet = input.quietHours === undefined ? tx`quiet_hours` : tx`${tx.json(input.quietHours ?? {})}::jsonb`;
  // Đổi múi giờ là đổi ranh giới của ngày, nên đề xuất xếp lịch đang chờ không còn đúng.
  await beginWrite(tx, { plan: next.timezone !== before.timezone });
  const [profile] = await tx<ProfileRow[]>`
    update app.profiles
    set display_name = ${next.displayName}, timezone = ${next.timezone}, week_start = ${next.weekStart}, quiet_hours = ${quiet},
        settings = settings
          ${reminders ? tx`|| jsonb_build_object('reminders', coalesce(settings -> 'reminders', '{}') || ${tx.json(reminders)}::jsonb)` : tx``}
          ${input.pomodoro ? tx`|| jsonb_build_object('pomodoro', ${tx.json(input.pomodoro)}::jsonb)` : tx``},
        version = version + 1, updated_at = now()
    where id = app.actor_id() and version = ${version}
    returning ${columns(tx)}`;
  if (!profile) throw new ApiError("VERSION_CONFLICT", 409);
  return toProfile(profile);
}
