import type { HubRef } from "@/modules/calendar/domain";
import type { TaskPriority } from "@/modules/tasks/domain";
import type { NewPlanInput } from "./schema";
import type { AvailabilityException, AvailabilityRule, ChangeGroup, Limits, OptionKind, PlanOption, SchedulingResult } from "./types";
import type { ScheduleWarnings } from "./warnings";

// Dạng dữ liệu mà màn hình nhận. Mọi thời điểm là chữ ISO theo UTC.

export type ExceptionDTO = AvailabilityException & { id: string };
export type AvailabilityDTO = {
  /** Xếp theo thứ rồi giờ. Khoảng qua nửa đêm là hai khoảng, "22:00"–"24:00" và "00:00"–"01:00" của thứ kế tiếp. */
  rules: AvailabilityRule[];
  /** Người dùng chưa đặt giờ rảnh: `rules` là giờ tạm của app. */
  usesDefault: boolean;
  limits: Limits;
  /** Số phút mỗi tuần mà các việc lặp lại đang cần. */
  repeatWeekMin: number;
  /** Chưa kết thúc, sớm nhất trước. */
  exceptions: ExceptionDTO[];
  /** Chỉ có khi vừa chặn thêm ngày: số việc lặp lại đã được dời khỏi các ngày đó. */
  moved?: number;
  /** Phiên bản của hồ sơ, cùng số với `GET /me`. Dùng cho `If-Match`. */
  version: number;
};

export type EffortDTO = {
  hubTaskId: string;
  /** Của riêng người gọi. null: chưa nhập. */
  remainingMin: number | null;
  /** Ước lượng chung chia cho số người được giao. App không tự dùng số này. */
  suggestedMin: number | null;
};

/** Một việc được nhắc tới trong đề xuất hay cảnh báo. Không có mục nào: task đã xóa, hoặc không còn trong nhóm. */
export type PlanItem = {
  id: string;
  kind: "task" | "hub_task";
  title: string;
  hub: HubRef | null;
  priority: TaskPriority;
  dueAt: string | null;
  remainingMin: number | null;
  /** Chỉ với task nhóm được giao cho mình. */
  suggestedMin: number | null;
};

export type PlanState = "proposed" | "applied" | "rejected" | "undone";
/** `stale`: một phiên trong nhóm đã bắt đầu, nên nhóm này không chọn được nữa. Các nhóm khác vẫn chọn được. */
export type PlanGroup = ChangeGroup & { stale: boolean };
export type PlanDTO = Omit<SchedulingResult, "groups" | "options"> & {
  groups: PlanGroup[];
  options: (Omit<PlanOption, "groups"> & { groups: PlanGroup[] })[];
  id: string;
  trigger: NewPlanInput["trigger"];
  state: PlanState;
  /** Cả đề xuất không còn áp dụng được: lịch hay thuật toán đã đổi, đã hết hạn, không còn là đề xuất, hoặc mọi nhóm đều `stale`. */
  stale: boolean;
  createdAt: string;
  expiresAt: string;
  window: { startAt: string; endAt: string };
  usesDefaultHours: boolean;
  /** Theo mã task. */
  items: Record<string, PlanItem>;
  choice: { option: OptionKind | null; groupIds: string[] } | null;
};

export type AppliedDTO = { id: string; state: "applied"; changes: number };

/**
 * `CHANGED`: phiên đã được sửa, khóa, ẩn hay xóa. `STARTED`: phiên đã bắt đầu, hoặc giờ cũ đã qua. `TAKEN`: giờ cũ đã có việc khác.
 * `TASK_GONE`: task đã xong, đã xóa, hoặc không còn là việc của mình.
 */
export type KeptReason = "CHANGED" | "STARTED" | "TAKEN" | "TASK_GONE";
export type UndoDTO = {
  id: string;
  /** `applied` khi không phiên nào trả về được. */
  state: "undone" | "applied";
  undone: number;
  kept: { blockId: string; itemId: string; title: string; reason: KeptReason }[];
};

export type HistoryItem = {
  id: string;
  trigger: NewPlanInput["trigger"];
  state: "applied" | "undone";
  appliedAt: string;
  undoneAt: string | null;
  changes: number;
  /** Chỉ lần gần nhất, khi chưa hoàn tác. */
  undoable: boolean;
};

export type WarningsDTO = ScheduleWarnings & { usesDefaultHours: boolean; items: Record<string, PlanItem> };
