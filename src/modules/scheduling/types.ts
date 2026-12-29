import type { Interval } from "@/modules/calendar/domain";
import type { TaskPriority } from "@/modules/tasks/domain";

// Dữ liệu vào và ra của engine xếp lịch. Chỉ là JSON thuần: kết quả được lưu vào database và vẽ lên bản xem trước.
// Mọi thời điểm là chữ ISO theo UTC, chính xác tới phút.

/** Ghi vào `schedule_plans.algorithm_ver`. Tăng khi cùng dữ liệu vào cho ra lịch khác. */
export const ALGORITHM_VERSION = "1";
export const MAX_ITEMS = 500;
export const MAX_WINDOW_DAYS = 31;
/** "14 ngày tới" của các nút nhìn xa. */
export const LOOKAHEAD_DAYS = 14;

export type Trigger =
  | { kind: "optimize_today" }
  | { kind: "optimize_range" }
  | { kind: "balance_overdue" }
  | { kind: "balance_hub_workload"; hubId: string }
  | {
      kind: "prioritize_task";
      itemId: string;
      /** `asap` kéo cả phiên còn hợp lệ của task lên chỗ sớm hơn. Hai giá trị kia để yên phiên đã nằm trong ngày được chọn. */
      target: "today" | "tomorrow" | "asap";
      /** Hai trường dưới chỉ có trong phương án (`PlanOption.trigger`): việc được phép dời, và phần còn lại được xếp tới lúc nào. */
      alsoMove?: string[];
      spillUntil?: string;
    };

export type SchedulingItem = {
  id: string;
  title: string;
  /** null: chưa có ước lượng. */
  remainingMin: number | null;
  priority: TaskPriority;
  dueAt: string | null;
  splittable: boolean;
  /** Các việc cần trước CHƯA xong. Mã không có trong `items` nghĩa là việc của người khác. */
  waitsFor: string[];
  /** null: task cá nhân. */
  hubId: string | null;
  /** Server đã biết việc này không xếp được, vì lý do engine không tự thấy. */
  cannotPlace?: ReasonCode | null;
};

/**
 * `manual`: người dùng tự chọn giờ này. Nó được ở ngoài giờ rảnh, và khi ở đó thì chỉ bị dời vì trùng giờ, quá giới hạn ngày hay
 * sau hạn. `schedule`: engine đã chọn.
 */
export type BlockOrigin = "manual" | "schedule";
export type SchedulingBlock = Interval & { id: string; itemId: string; locked: boolean; version: number; origin: BlockOrigin };

/** 0 = Chủ nhật … 6 = Thứ bảy. Giờ địa phương; `localEnd` là "24:00" (hoặc "00:00") khi khoảng kéo tới hết ngày. */
export type AvailabilityRule = { weekday: number; localStart: string; localEnd: string; kind: "available" | "break" };
/** `busy` và `break` luôn thắng `available`. */
export type AvailabilityException = Interval & { kind: "available" | "busy" | "break" };
export type Availability = { rules: AvailabilityRule[]; exceptions: AvailabilityException[] };

/** `weekendCapMin` là giới hạn của thứ Bảy và Chủ nhật; thiếu thì như ngày thường. Đọc qua `capOn` trong advice.ts. */
export type Limits = { dailyCapMin: number; weekendCapMin?: number; minSessionMin: number; maxSessionMin: number; breakMin: number };

export type SchedulingInput = {
  now: string;
  timezone: string;
  window: Interval;
  trigger: Trigger;
  items: SchedulingItem[];
  /**
   * Sự kiện, buổi học, thi, họp. `fixed` và `blocks` phải phủ trọn các ngày địa phương mà `window` chạm vào (kể cả phần đã
   * qua của hôm nay, để tính giới hạn ngày), và nên phủ 31 ngày từ `now`, vì thời gian dư được đếm trên khoảng đó.
   */
  fixed: Interval[];
  blocks: SchedulingBlock[];
  availability: Availability;
  limits: Limits;
};

export type ReasonCode =
  | "NEEDS_ESTIMATE"
  | "NO_FREE_TIME"
  | "DAILY_CAP"
  /** Còn chỗ, nhưng chỗ nào cũng ngắn hơn phiên ngắn nhất (hoặc hơn cả việc, với việc không cho chia), hoặc phần còn lại quá ngắn. */
  | "SESSION_TOO_SHORT"
  | "BLOCKED_BY_DEPENDENCY"
  /** Chỉ còn chỗ sau hạn. */
  | "AFTER_DEADLINE";

export type Change = {
  kind: "create" | "move" | "resize" | "remove";
  /** null khi và chỉ khi `create`. */
  blockId: string | null;
  itemId: string;
  before: (Interval & { version: number }) | null;
  /** null khi và chỉ khi `remove`. */
  after: Interval | null;
  /** Phiên mới kết thúc sau hạn của việc: nhãn "trễ". */
  late: boolean;
  /** Chỉ khi xếp lại kế hoạch học. */
  study?: { planId: string; kind: "learn" | "practice" | "review" | "group" | "final" };
};

/** Các thay đổi phải đi cùng nhau. Chọn tập con nào của các nhóm thì lịch vẫn hợp lệ. */
export type ChangeGroup = { id: string; changes: Change[] };

export type Unscheduled = {
  itemId: string;
  reason: ReasonCode;
  /** null khi chưa có ước lượng. */
  missingMin: number | null;
  /** Việc cần trước đang chặn. */
  blockedBy: string[];
};

export type OptionKind = "defer_lower_priority" | "split" | "reduce_estimate" | "extend_availability" | "accept_shortfall";

export type PlanOption = {
  kind: OptionKind;
  groups: ChangeGroup[];
  /** Phút của task xếp được trong khoảng đã chọn, xếp vào sau đó, và không xếp được. */
  placedMin: number;
  laterMin: number;
  missingMin: number;
  /** Các việc bị dời. */
  movedItemIds: string[];
  /** Giờ rảnh phải thêm cùng lúc áp dụng. */
  addAvailability: AvailabilityException[];
  /** Phạm vi đã nới của phương án này; xem `optionInput`. */
  trigger: Trigger;
};

export type Clash = { blockId: string; itemId: string; with: "fixed" | "block"; blockId2: string | null; startAt: string; endAt: string };

export type SchedulingResult = {
  algorithm: string;
  groups: ChangeGroup[];
  unscheduled: Unscheduled[];
  /** Chỗ trùng vẫn còn sau khi áp dụng: engine không được dời các phiên đó. */
  conflicts: Clash[];
  /** Chỉ có với `prioritize_task` khi thiếu giờ. Khi đó `groups` rỗng: người dùng phải chọn. */
  options: PlanOption[];
  /** Phần đã bị cắt vì vượt giới hạn. */
  limited: {
    droppedItems: number;
    windowEndsAt: string | null;
    /** `optimize_range` đã dời đủ 10 lần mà vẫn còn cân bằng thêm được: bấm lần nữa thì làm tiếp. */
    moreToBalance: boolean;
  };
};
