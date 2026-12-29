import type { BlockKind } from "@/modules/study-plan/domain";
import type { SubjectDTO } from "@/modules/academic/service";
import type { TaskPriority, TaskStatus } from "@/modules/tasks/domain";

/** Hub của một mục trên lịch riêng. */
export type HubRef = { id: string; name: string; color: SubjectDTO["color"] };

/** `BEFORE_LEARNING`: phiên ôn đứng trước lúc học xong bài đó. `OVERLAP`: trùng sự kiện, buổi học hoặc lịch họp nhóm. Hai phiên thì không bao giờ trùng nhau. */
export type BlockConflict = "DEADLINE_MOVED" | "OVERLAP" | "BEFORE_LEARNING" | null;

export type BlockDTO = {
  id: string;
  /** Đúng một trong `taskId` và `hubTaskId` có giá trị. */
  taskId: string | null;
  hubTaskId: string | null;
  /** null: phiên của task cá nhân, hoặc của task nhóm không còn là việc của mình; khi đó không mở được task, và phiên chỉ còn kết
   * thúc sớm hơn hay xóa được. */
  hub: HubRef | null;
  /** Với task nhóm không còn là việc của mình: tên lúc đó. */
  taskTitle: string;
  /** Thời điểm UTC dạng ISO. Hiển thị theo múi giờ trong hồ sơ, không theo thiết bị. */
  startAt: string;
  endAt: string;
  locked: boolean;
  /**
   * Task được mở lại nhưng giờ cũ đã có phiên khác. Phiên không chiếm chỗ và không tính vào thời lượng,
   * cho đến khi người dùng đặt giờ cho nó.
   */
  displaced: boolean;
  conflict: BlockConflict;
  /** Phiên của kế hoạch học. */
  studyPlanId: string | null;
  studyKind: BlockKind | null;
  version: number;
};

export const EVENT_KINDS = ["class", "exam", "meeting", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const SERIES_KINDS = ["class", "other"] as const;
export type SeriesKind = (typeof SERIES_KINDS)[number];

export type EventDTO = {
  id: string;
  subjectId: string | null;
  kind: EventKind;
  title: string;
  /** Thời điểm UTC dạng ISO. Hiển thị theo múi giờ trong hồ sơ. */
  startAt: string;
  endAt: string;
  /** Khóa giữ giờ: phải mở khóa trước rồi mới đổi giờ được. Lịch thi khóa sẵn. */
  locked: boolean;
  location: string | null;
  notes: string | null;
  version: number;
};

export type Interval = { startAt: string; endAt: string };

/** Một mục đang chiếm chỗ trên lịch. `id` là sự kiện, quy tắc, lịch họp nhóm hoặc phiên; `ref` phân biệt từng buổi của một quy tắc. */
export type Slot = Interval & { ref: string; type: "event" | "series" | "hub_event" | "block"; id: string; title: string };

/**
 * Cảnh báo: `itemId` (sự kiện hoặc quy tắc vừa lưu) trùng giờ với mục `type`/`id`. Không bao giờ chặn việc lưu.
 * `startAt`, `endAt` là lần đầu mục kia trùng; `count` là số lần, vì hai lịch lặp có thể trùng mỗi tuần.
 */
export type Clash = Interval & { itemId: string; type: Slot["type"]; id: string; title: string; count: number };

export const CALENDAR_KINDS = ["deadline", "event", "class", "exam", "block"] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

/** Một ô trên lịch. Chỉ là cách nhìn sáu nguồn dữ liệu; không được lưu ở đâu. */
export type CalendarItem = {
  /** `task:{id}:due`, `event:{id}`, `series:{id}:{ngày gốc}`, `block:{id}`, `hub-task:{id}:due` hoặc `hub-event:{id}`. Dời buổi học không làm đổi khóa. */
  key: string;
  /** Để chọn icon và để lọc. Lịch họp, cả của nhóm, và lịch lặp loại khác là `event`. */
  kind: CalendarKind;
  /** Nơi sửa mục này: `/tasks`, `/events`, `/event-series`, `/time-blocks`, `/hub-tasks` hoặc `/hub-events`, cùng với `sourceId`. */
  source: "task" | "event" | "series" | "block" | "hub_task" | "hub_event";
  sourceId: string;
  /** Của nguồn, dùng cho `If-Match`. Với buổi học là của quy tắc. */
  version: number;
  title: string;
  /** Thời điểm UTC dạng ISO. Hạn chót là một thời điểm nên `endAt` là null. */
  startAt: string;
  endAt: string | null;
  subjectId: string | null;
  /** Khóa màu của môn hoặc của Hub; null khi không thuộc môn hay Hub nào. */
  color: SubjectDTO["color"] | null;
  location: string | null;
  /** Không kéo được. Hạn chót và lịch họp nhóm luôn vậy; sự kiện và phiên thì theo khóa của chúng. */
  locked: boolean;
  /** Buổi học có giờ khác quy tắc. */
  moved: boolean;
  /** Chỉ phiên làm việc mới có; xem `blockConflict`. */
  conflict: BlockConflict;
  /** Task của hạn chót hoặc của phiên đã xong. Phiên của task đã xong chỉ được kết thúc sớm hơn. Với task nhóm là phần của mình
   * đã xong, hoặc task không còn là việc của mình. */
  completed: boolean;
  /** Phiên của kế hoạch học. */
  studyPlanId: string | null;
  studyKind: BlockKind | null;
  /** Task cá nhân mà phiên hoặc hạn chót thuộc về. */
  taskId: string | null;
  /** Task nhóm mà phiên hoặc hạn chót thuộc về. */
  hubTaskId: string | null;
  /** Hub của phiên, hạn chót hoặc lịch họp; xem `BlockDTO.hub`. */
  hub: HubRef | null;
  /** Ngày gốc của buổi học, là `occurrenceDate` khi sửa hoặc xóa. */
  originalDate: string | null;
  /** Múi giờ của quy tắc: giờ gửi lên khi dời một buổi học tính theo múi này. Mục khác theo hồ sơ. */
  timezone: string | null;
};

/** Một task chưa có phiên nào đang chạy hay sắp tới. */
export type UnscheduledItem = {
  /** Để tạo phiên: `task` gửi `taskId`, `hub_task` gửi `hubTaskId`. */
  source: "task" | "hub_task";
  id: string;
  title: string;
  priority: TaskPriority;
  dueAt: string | null;
  /** Của cả task. */
  estimatedMin: number | null;
  /** Chỉ task cá nhân có. */
  remainingMin: number | null;
  subjectId: string | null;
  /** Khóa màu của môn hoặc của Hub. */
  color: SubjectDTO["color"] | null;
  hub: HubRef | null;
  version: number;
};
/** `items` có tối đa 100 mục; `total` đếm đủ. */
export type UnscheduledDTO = { items: UnscheduledItem[]; total: number };

/** Một dòng của cột Nhiệm vụ. Quy tắc nhóm: docs/superpowers/specs/2026-12-26-lich-nhiem-vu-design.md. */
export type DailyItem = UnscheduledItem & {
  group: "overdue" | "day" | "done";
  /** Task nhóm: phần của mình. */
  done: boolean;
  /** Chỉ task cá nhân có; để mở lại đúng trạng thái. Task nhóm là null. */
  status: TaskStatus | null;
  progressPct: number;
};
export type DailyDTO = { date: string; items: DailyItem[] };

type Span = { start: number; end: number };
const toSpan = ({ startAt, endAt }: Interval): Span => ({ start: Date.parse(startAt), end: Date.parse(endAt) });

/** Nơi duy nhất quyết định thế nào là trùng. Khoảng nửa mở: kết thúc 10:00 và bắt đầu 10:00 không trùng nhau. */
const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** Mục có chạm vào khoảng không, theo cùng luật với trùng giờ. */
export const touches = (item: Interval, range: Interval) => overlaps(toSpan(item), toSpan(range));

/** Mỗi cặp (mục của tôi, mục khác) cho một cảnh báo, xếp theo lần trùng đầu tiên. `others` có thể chứa cả `mine`. */
export function findClashes(mine: Slot[], others: Slot[]): Clash[] {
  const found = new Map<string, Clash>();
  const byStart = others.map((slot) => ({ slot, span: toSpan(slot) })).sort((a, b) => a.span.start - b.span.start);
  for (const slot of mine) {
    const span = toSpan(slot);
    for (const { slot: other, span: otherSpan } of byStart) {
      if (otherSpan.start >= span.end) break; // mọi mục sau đó còn bắt đầu muộn hơn
      if (other.ref === slot.ref || !overlaps(span, otherSpan)) continue;
      const key = `${slot.id} ${other.type} ${other.id}`;
      const clash = found.get(key);
      if (clash) clash.count++;
      else {
        const { type, id, title, startAt, endAt } = other;
        found.set(key, { itemId: slot.id, type, id, title, startAt, endAt, count: 1 });
      }
    }
  }
  return [...found.values()].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
}

const MINUTE = 60_000;

/**
 * Tính lúc đọc, không lưu, nên đổi hạn hay đổi lịch là đúng ngay. `fixed` là sự kiện, buổi học và lịch họp nhóm quanh phiên.
 *
 * Vướng cả hai thì báo `DEADLINE_MOVED`: trùng giờ thì nhìn lưới lịch là thấy, còn trễ hạn thì không, và hậu quả
 * nặng hơn. Dời phiên về trước hạn xong mà vẫn trùng thì `OVERLAP` hiện ra.
 *
 * Hạn chính xác đến phút và phút đó vẫn còn trong hạn: phiên kết thúc lúc 24:00 không trễ so với hạn mặc định 23:59.
 * Phiên `displaced` không chiếm chỗ nên không trùng với gì.
 */
export function blockConflict(
  block: Interval & { displaced: boolean },
  dueAt: string | null,
  fixed: Interval[],
): BlockConflict {
  if (dueAt !== null && Date.parse(block.endAt) > Date.parse(dueAt) + MINUTE) return "DEADLINE_MOVED";
  if (block.displaced) return null;
  const span = toSpan(block);
  return fixed.some((item) => overlaps(span, toSpan(item))) ? "OVERLAP" : null;
}
