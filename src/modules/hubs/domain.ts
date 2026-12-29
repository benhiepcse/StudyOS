import type { SubjectColor } from "@/modules/academic/schema";
import type { NewVoteInput, VoteChoice } from "./schema";

/** Biểu tượng có sẵn của Hub và tên của nó, theo thứ tự hiện. Trùng CHECK trong 0012_hub_overview.sql. */
export const HUB_ICONS = [
  ["circuit", "Mạch điện"], ["cpu", "Vi xử lý"], ["code", "Lập trình"], ["brain", "Bộ não"], ["atom", "Nguyên tử"], ["flask", "Bình thí nghiệm"],
  ["calculator", "Máy tính"], ["book", "Sách"], ["graduation", "Mũ tốt nghiệp"], ["presentation", "Thuyết trình"], ["rocket", "Tên lửa"],
  ["trophy", "Cúp"], ["globe", "Quả địa cầu"], ["palette", "Bảng màu"], ["music", "Âm nhạc"], ["users", "Nhóm người"],
] as const;
export type HubIconKey = (typeof HUB_ICONS)[number][0];

/** Mọi thành viên nhận đúng cùng một nội dung. `createdBy` chỉ để hiển thị, không cho thêm quyền gì. */
export type HubDTO = {
  id: string;
  name: string;
  description: string | null;
  color: SubjectColor;
  icon: HubIconKey | null;
  /** Có ảnh thì khác null, và ảnh được ưu tiên hơn `icon`. Đổi theo nội dung ảnh, nên đưa vào địa chỉ:
   * `/api/v1/hubs/{id}/avatar?v={avatarTag}`. */
  avatarTag: string | null;
  createdBy: string | null;
  memberCount: number;
  createdAt: string;
  version: number;
};

/** Hub trong thùng rác. `last_member_left`: người gọi tự khôi phục được; `vote`: cần biểu quyết. */
export type DeletedHubDTO = {
  id: string;
  name: string;
  color: SubjectColor;
  reason: "vote" | "last_member_left";
  deletedAt: string;
  purgeAfter: string;
};

export type MemberDTO = {
  userId: string;
  name: string;
  status: "active" | "left" | "removed";
  joinedAt: string;
  leftAt: string | null;
};

/** Mã cũng là đoạn cuối của link `/join/{mã}`. `code` null khi người gọi không còn được xem lời mời này. */
export type InviteDTO = { id: string; code: string | null; createdBy: string | null; createdAt: string; expiresAt: string };

/** `hubId` chỉ có khi người gọi đã ở trong Hub. */
export type InvitePreviewDTO = { hubId: string | null; name: string; color: SubjectColor; memberCount: number };

export type VoteAction = NewVoteInput["action"];
export type VoteState = "open" | "passed" | "rejected" | "expired" | "cancelled";

export type VoteDTO = {
  id: string;
  action: VoteAction;
  /** Người bị đề nghị xóa hoặc nhận lại; null với việc của cả Hub. */
  target: { id: string; name: string } | null;
  openedBy: { id: string; name: string } | null;
  state: VoteState;
  /** Chỉ có khi `cancelled`. Hai lý do cuối: đủ phiếu nhận lại, nhưng Hub hoặc người đó đã ở mức tối đa. */
  cancelReason: "withdrawn" | "hub_deleted" | "too_few_voters" | "hub_full" | "target_hub_limit" | null;
  createdAt: string;
  closesAt: string;
  decidedAt: string | null;
  /** Số phiếu đồng ý phải có để thông qua. */
  needed: number;
  /** Mọi cử tri. `choice` null là chưa bỏ phiếu; `voided` là đã rời Hub, không còn được tính. */
  ballots: { userId: string; name: string; choice: VoteChoice | null; voided: boolean }[];
  myChoice: VoteChoice | null;
  /** Vì sao người gọi không bỏ phiếu được; null là được. `joined_later`: vào, hoặc vào lại, sau khi biểu quyết mở. */
  cannotVote: "closed" | "target" | "joined_later" | null;
  canCancel: boolean;
};

/** Một biểu quyết người gọi có thể mở. `blocked` null là mở được ngay; `until` chỉ có khi `wait`. */
export type VoteOptionDTO = {
  action: VoteAction;
  targetUserId: string | null;
  blocked: "open" | "wait" | "too_few_members" | "hub_full" | null;
  until: string | null;
};

/** Giao diện phải có câu chung cho hành động chưa biết. */
export const HUB_ACTIONS = [
  "hub_created", "hub_edited", "hub_deleted", "hub_restored",
  "member_joined", "member_left", "invite_created", "invite_revoked",
  "vote_opened", "ballot_cast", "vote_closed", "member_removed", "member_readmitted",
  "task_created", "task_edited", "task_moved", "task_deleted", "task_restored", "task_assigned",
  "sprint_created", "sprint_edited", "sprint_started", "sprint_completed", "sprint_reopened", "sprint_deleted",
  "tasks_unassigned", "task_labeled", "comment_added", "comment_edited", "comment_deleted", "link_added", "link_removed", "file_added", "file_removed",
  "item_added", "item_edited", "item_removed", "label_created", "label_edited", "label_deleted",
  "milestone_created", "milestone_edited", "milestone_deleted", "avatar_changed", "avatar_removed",
] as const;

export type ActivityDTO = {
  id: number;
  /**
   * null: hệ thống, hoặc tài khoản đã xóa. Với kết quả biểu quyết (`vote_closed`, `member_removed`, `member_readmitted`,
   * `hub_deleted` có reason `vote`, `hub_restored`) đây chỉ là người có thao tác làm biểu quyết ngã ngũ, không phải người quyết định.
   */
  actor: { id: string; name: string } | null;
  action: string;
  resourceType: string;
  resourceId: string;
  /** Tên của thành viên được nói tới: `resourceType` là `member`, hoặc là `vote` về một người. */
  resourceName: string | null;
  /** `hub_edited`: `{trường: {from, to}}`; `hub_deleted`: `{reason}`; `invite_created`: `{days}`;
   * biểu quyết: `{action, targetId?}`, thêm `{state, reason?}` ở `vote_closed` và `{choice: {from, to}}` ở `ballot_cast`.
   * `task_*`, `sprint_*`: `label` là tên lúc đó, thêm `{trường: {from, to}}` của những gì đã đổi (`sprint` và `primary` là tên, không
   * phải mã); `task_assigned`: `added?`, `removed?` là tên người; `sprint_completed`: số liệu chốt và `movedTo`.
   * `comment_*`, `link_*`, `file_*`, `item_*`, `task_labeled`: `resourceType` là `task`, `label` là tên task; `item` là tên của link, file hay việc nhỏ.
   * `link_*` và `file_*` của cả Hub: `resourceType` là `hub` và không có `label`.
   * `tasks_unassigned`: `resourceName` là người vừa rời, `tasks` là tối đa 20 tên task, `count` là tổng số. */
  diff: Record<string, unknown>;
  createdAt: string;
};
