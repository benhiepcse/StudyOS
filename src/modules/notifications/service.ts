import { z } from "zod";
import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";

export const NOTIFICATION_KINDS = [
  "member_joined", "vote_opened", "vote_closed", "member_removed", "member_readmitted", "hub_deleted", "hub_restored",
  "task_assigned", "task_due_changed", "task_commented",
  "meeting_created", "meeting_edited", "meeting_deleted",
  "task_due_soon", "exam_soon", "meeting_soon", "session_soon", // lời nhắc, do app.send_reminders gửi (0015_focus.sql)
  "day_end", // cuối ngày còn việc chưa xong, do app.send_day_ends gửi (0018_day_end.sql)
] as const;

export type NotificationDTO = {
  id: string;
  kind: (typeof NOTIFICATION_KINDS)[number];
  /** Để làm link. null khi người nhận không còn là thành viên hoặc Hub đã xóa; khi đó `data` chỉ còn `hubName`. Biểu quyết khôi
   * phục là ngoại lệ: Hub đang ở thùng rác, nhưng ai được bỏ phiếu thì mở được biểu quyết. */
  hubId: string | null;
  /**
   * `member_joined` có thêm `personName`. `vote_opened`, `vote_closed`, `hub_deleted`, `hub_restored` có `voteId`, `action`,
   * `personName?`; ba loại sau có cả `state`, `reason?`. `task_assigned`, `task_due_changed`, `task_commented` có `taskId`, `title`, `personName`
   * (người vừa bấm); `task_due_changed` có `dueAt`, null là đã bỏ hạn. Ba loại `meeting_*` có
   * `eventId`, `title`, `startAt`, `personName`.
   *
   * Lời nhắc có `title`, `dueAt` (hạn, hoặc giờ bắt đầu) và một mã: `task_due_soon` `taskId`, `exam_soon` `examId`,
   * `meeting_soon` `eventId`, `session_soon` `blockId`. Việc cá nhân không có `hubName`, và `hubId` là null.
   *
   * `day_end` chỉ có `day` (ngày địa phương) và `count` (số việc đến hạn ngày đó chưa xong).
   */
  data: { hubName?: string } & Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};
export type NotificationPage = { items: NotificationDTO[]; nextCursor: string | null; unread: number };

const PAGE = 30;

export const notificationQuery = z.strictObject({ cursor: z.guid("Vị trí trang không hợp lệ.").optional() });
/** Không gửi `ids` nghĩa là mọi thông báo. */
export const readInput = z.strictObject({
  ids: z.array(z.guid("Mã thông báo không hợp lệ.")).max(100, "Mỗi lần tối đa 100 thông báo.").optional(),
});

export async function listNotifications(tx: Tx, cursor?: string): Promise<NotificationPage> {
  const rows = await tx`
    select n.id, n.kind, n.read_at as "readAt", n.created_at as "createdAt",
      case when a.active then n.hub_id end as "hubId",
      -- Không có hubName: chuyện của riêng người nhận, không phụ thuộc Hub nào.
      case when a.active or not n.data ? 'hubName' then n.data else jsonb_build_object('hubName', n.data -> 'hubName') end as data
    from app.notifications n, lateral (select app.is_active_member(n.hub_id)
      or n.data ->> 'action' = 'restore_hub' and app.sees_vote(n.hub_id, 'restore_hub') as active) a
    ${cursor ? tx`where (n.created_at, n.id) < (select c.created_at, c.id from app.notifications c where c.id = ${cursor})` : tx``}
    order by n.created_at desc, n.id desc limit ${PAGE + 1}`;
  const items = rows.slice(0, PAGE).map((row) => ({
    ...row, readAt: row.readAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
  }) as NotificationDTO);
  return { items, nextCursor: rows.length > PAGE ? items[PAGE - 1].id : null, unread: await countUnread(tx) };
}

async function countUnread(tx: Tx): Promise<number> {
  const [{ unread }] = await tx`select count(*)::int as unread from app.notifications where read_at is null`;
  return unread;
}

/** Thông báo không phải của người gọi được bỏ qua, giống hệt một mã không tồn tại. */
export async function readNotifications(tx: Tx, ids?: string[]): Promise<{ unread: number }> {
  await beginWrite(tx, { plan: false });
  await tx`select app.read_notifications(${ids ?? null}::uuid[])`;
  return { unread: await countUnread(tx) };
}
