import type { Tx } from "@/shared/db/client";

export type SyncState = { userId: string; syncRev: number; /** Phiên bản hồ sơ: tên, múi giờ và ngày đầu tuần nằm trong khung trang do server dựng. */ profile: number };

/** Người đang gọi và số phiên bản dữ liệu của họ. Số tăng sau mỗi lệnh ghi; khác số đang giữ nghĩa là có gì đó đã đổi. */
export async function syncState(tx: Tx): Promise<SyncState> {
  const [state] = await tx<SyncState[]>`
    select s.user_id as "userId", s.sync_rev as "syncRev", p.version as profile
    from app.user_state s join app.profiles p on p.id = s.user_id where s.user_id = app.actor_id()`;
  return state!;
}
