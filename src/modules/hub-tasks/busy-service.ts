import { visibleHub } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import type { BusyDayDTO } from "./busy";

/** Các ngày mà thành viên đang ở trong Hub đã chặn cả ngày. Không có gì khác từ lịch riêng của ai. */
export async function getBusyDays(tx: Tx, hubId: string): Promise<BusyDayDTO[]> {
  await visibleHub(tx, hubId);
  const rows = await tx<{ userId: string; startAt: Date; endAt: Date }[]>`
    select user_id as "userId", start_at as "startAt", end_at as "endAt" from app.hub_busy_days(${hubId}) order by start_at, user_id`;
  return rows.map(({ userId, startAt, endAt }) => ({ userId, startAt: startAt.toISOString(), endAt: endAt.toISOString() }));
}
