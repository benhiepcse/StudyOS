import type { SubjectColor } from "@/modules/academic/schema";
import type { ActivityDTO } from "@/modules/hubs/domain";
import type { TaskPriority } from "@/modules/tasks/domain";

/** Bốn cột của Board, theo thứ tự hiện. "Bị chặn" là `blockedReason`, không phải một cột. */
export const HUB_TASK_STATUSES = ["todo", "in_progress", "review", "done"] as const;
export type HubTaskStatus = (typeof HUB_TASK_STATUSES)[number];

/** Mọi thành viên nhận đúng cùng một nội dung. */
export type HubTaskDTO = {
  id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: HubTaskStatus;
  /** Luôn null khi `done`. */
  blockedReason: string | null;
  /** null: Backlog. */
  sprintId: string | null;
  /** Thời điểm UTC dạng ISO. Hiển thị theo múi giờ trong hồ sơ của người xem. */
  dueAt: string | null;
  /** Ước lượng chung của cả task, không phải của từng người. */
  estimatedMin: number | null;
  /** Khoảng thời gian nhóm dự kiến làm; cùng có hoặc cùng null. Không phải phiên của ai, và không đổi hạn. */
  plannedStartAt: string | null;
  plannedEndAt: string | null;
  points: number | null;
  /** Có người rời nhóm khi phần của họ chưa xong, và chưa ai giao lại. */
  needsReassignment: boolean;
  /** Người chính trước. Có thể gồm người đã rời nhóm: họ chỉ ở lại khi phần của họ đã xong. */
  assignees: { userId: string; isPrimary: boolean; done: boolean }[];
  labelIds: string[];
  /** Số việc nhỏ (checklist) đã xong và tổng số. Phần của từng người nằm ở `assignees`. */
  partsDone: number;
  partsTotal: number;
  /** Các task còn sống mà task này đang chờ. Task trong thùng rác không có ở đây; khôi phục thì có lại. */
  waitsFor: string[];
  /** Bao nhiêu task trong `waitsFor` chưa xong. Task đang làm mà số này lớn hơn 0 thì cảnh báo, không cấm. */
  openDeps: number;
  linkCount: number;
  fileCount: number;
  commentCount: number;
  createdBy: string | null;
  createdAt: string;
  completedAt: string | null;
  /** Không tăng khi chỉ đổi thứ tự, bình luận, link, việc nhỏ hay phụ thuộc. */
  version: number;
};

export type SprintSummary = { total: number; done: number; points: number; donePoints: number };
/** Ba ô nhìn lại; ô trống là null. */
export type SprintRetro = { good: string | null; bad: string | null; next: string | null };
export type SprintDTO = {
  id: string;
  name: string;
  goal: string | null;
  /** Ngày dạng "2027-01-04", không có múi giờ. */
  startOn: string;
  endOn: string;
  state: "upcoming" | "active" | "completed";
  startedAt: string | null;
  completedAt: string | null;
  /** Chốt lúc kết thúc, tính cả việc sau đó chuyển đi. Chỉ có khi `completed`. */
  summary: SprintSummary | null;
  /** Null khi chưa ai viết gì. Chỉ sửa được khi `completed`, nhưng vẫn còn đó khi Sprint được mở lại. */
  retro: SprintRetro | null;
  createdAt: string;
  version: number;
};

/** `tasks` theo thứ tự chung của cả Hub: lọc theo cột hay theo Sprint thì vẫn đúng thứ tự. `sprints` theo ngày bắt đầu,
 * `labels` theo tên, `milestones` theo ngày. */
export type WorkDTO = { tasks: HubTaskDTO[]; sprints: SprintDTO[]; labels: LabelDTO[]; milestones: MilestoneDTO[] };

export type LabelDTO = { id: string; name: string; color: SubjectColor; version: number };
/** `dueOn` là ngày, không có múi giờ. */
export type MilestoneDTO = { id: string; title: string; dueOn: string; doneAt: string | null; version: number };

/** Lịch họp của Hub. `link` luôn là `http:` hoặc `https:`. */
export type HubEventDTO = {
  id: string;
  hubId: string;
  title: string;
  /** Thời điểm UTC dạng ISO. */
  startAt: string;
  endAt: string;
  location: string | null;
  link: string | null;
  createdBy: string | null;
  version: number;
};
/** Mọi thứ chạm vào khoảng đang xem. Không có gì từ lịch riêng của ai. */
export type HubCalendarDTO = {
  /** Task có hạn HOẶC khoảng dự kiến chạm vào khoảng: cái còn lại của nó có thể nằm ngoài. */
  tasks: HubTaskDTO[];
  sprints: SprintDTO[];
  milestones: MilestoneDTO[];
  meetings: HubEventDTO[];
};

export type ChecklistItemDTO = { id: string; title: string; done: boolean };
/** `url` luôn là `http:` hoặc `https:`. Server không bao giờ tải nó. */
export type LinkDTO = { id: string; url: string; title: string; createdAt: string };
/** `uploadedBy` null khi tài khoản đã xóa. `taskId` null là file chung của Hub. */
export type FileDTO = { id: string; name: string; size: number; uploadedBy: string | null; createdAt: string; taskId: string | null; taskTitle: string | null };
/** Link chung của Hub, cũ trước; mọi file của Hub kể cả trong task, mới trước. `used`: số byte đã chiếm, gồm cả file của task trong thùng rác. */
export type DocsDTO = { links: LinkDTO[]; files: FileDTO[]; used: number };
/** `authorId` null khi tài khoản đã xóa. */
export type CommentDTO = { id: string; authorId: string | null; body: string; createdAt: string; editedAt: string | null; version: number };

/** Việc nhỏ theo thứ tự hiện, link và bình luận cũ trước, `history` là 50 dòng nhật ký mới nhất của task, mới trước. */
export type HubTaskDetailDTO = HubTaskDTO & {
  hubId: string;
  checklist: ChecklistItemDTO[];
  links: LinkDTO[];
  files: FileDTO[];
  comments: CommentDTO[];
  history: ActivityDTO[];
};

export type OverviewDTO = {
  /** Sprint đang chạy. */
  sprint: SprintDTO | null;
  /** Mọi task còn sống của Hub, không chỉ của Sprint. `overdue`: chưa xong mà hạn đã qua, có thể trùng với các số kia. */
  counts: { total: number; done: number; inProgress: number; review: number; overdue: number };
  /** Mọi thành viên hiện tại, theo thứ tự vào Hub. `done`: đã xong phần của mình. `estimatedMin`: tổng ước lượng của các task mà
   * phần của họ chưa xong; ước lượng là của cả task nên task nhiều người được tính đủ cho từng người. */
  load: { userId: string; assigned: number; done: number; estimatedMin: number }[];
  /** Từ lúc này đến hết ngày thứ 14 sau hôm nay, chưa xong, gần nhất trước. `at`: thời điểm ISO với task, ngày "2027-01-10" với mốc. */
  upcoming: { kind: "task" | "milestone"; id: string; title: string; at: string }[];
  activity: ActivityDTO[];
};

/** Một ngày của Sprint, theo múi giờ của người xem. Sprint kéo dài quá `endOn` thì có thêm các ngày sau đó. */
export type BurndownDayDTO = {
  /** "2027-01-04" */
  date: string;
  /** Số việc nên còn lại lúc hết ngày. Tính từ số việc cuối ngày Sprint bắt đầu, về 0 ở `endOn`; không đổi khi thêm việc giữa chừng.
   * Null trước ngày Sprint bắt đầu, khi ngày đó chưa tới hoặc lúc đó Sprint không có việc; `points` null khi lúc đó không task nào có điểm. */
  ideal: { tasks: number; points: number | null } | null;
  /** Lúc hết ngày; hôm nay thì là lúc này. Null: ngày chưa tới, sau khi Sprint kết thúc, hoặc trước khi Sprint được tạo. */
  actual: {
    total: number;
    remaining: number;
    /** Chỉ cộng các task có điểm, theo điểm của ngày đó. Null khi không task nào có điểm. */
    points: { total: number; remaining: number } | null;
    /** Số task chưa có điểm, nên không nằm trong `points`. */
    unpointed: number;
    /** Số task thêm vào và rút ra so với hôm trước. Luôn là 0 đến hết ngày Sprint bắt đầu. */
    added: number;
    removed: number;
  } | null;
};
/** Chỉ các task có hạn. `done`: đã xong; `onTime`: xong không muộn hơn hạn; `rate` = onTime / done, null khi chưa có task nào xong.
 * `overdue`: chưa xong mà hạn đã qua, không nằm trong `rate`. */
export type OnTimeDTO = { done: number; onTime: number; rate: number | null; overdue: number };
/** `assigned`: số task được giao; `done`: đã xong phần của mình. `estimatedMin`: tổng ước lượng của các task mà phần của họ chưa
 * xong, tính đủ cho từng người; null khi có việc chưa xong mà chưa việc nào được ước lượng. `unestimated`: số việc chưa xong, chưa ước lượng. */
export type LoadDTO = { userId: string; assigned: number; done: number; estimatedMin: number | null; unestimated: number };
export type InsightDTO = {
  /** Sprint được chọn; null khi không chọn và Hub chưa bắt đầu Sprint nào. `onTime` và `load` ở đây chỉ tính task đang nằm trong nó. */
  sprint: { info: SprintDTO; /** Null khi Sprint chưa bắt đầu. */ burndown: BurndownDayDTO[] | null; onTime: OnTimeDTO; load: LoadDTO[] } | null;
  /** Mọi task còn sống của Hub. `load`: mọi thành viên hiện tại, theo thứ tự vào Hub. */
  onTime: OnTimeDTO;
  load: LoadDTO[];
  /** Tối đa 20 Sprint kết thúc gần nhất, cũ trước. Số đã chốt lúc kết thúc, gồm cả việc sau đó chuyển đi. */
  completed: {
    id: string; name: string; startOn: string; endOn: string; completedAt: string; total: number; done: number;
    points: { total: number; done: number } | null;
  }[];
};

export type TrashedTaskDTO = { id: string; title: string; status: HubTaskStatus; deletedAt: string; purgeAfter: string };
