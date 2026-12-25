import type { Tx } from "@/shared/db/client";

export type SyncState = { userId: string; syncRev: number };

/** Người đang gọi và số phiên bản dữ liệu của họ. Số tăng sau mỗi lệnh ghi; khác số đang giữ nghĩa là có gì đó đã đổi. */
export async function syncState(tx: Tx): Promise<SyncState> {
  const [state] = await tx<SyncState[]>`
    select user_id as "userId", sync_rev as "syncRev" from app.user_state where user_id = app.actor_id()`;
  return state!;
}
