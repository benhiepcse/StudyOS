import type { Availability } from "@/modules/scheduling/types";
import type { Span } from "@/modules/scheduling/spans";

// Dữ liệu vào và ra của engine kế hoạch học. Ngày là "YYYY-MM-DD" theo múi giờ hồ sơ; giờ của phiên là phút từ epoch.

export const ENGINE_VERSION = "1";
export const MAX_PLAN_DAYS = 370;
/** Phiên ôn ngắn nhất, phút. */
export const MIN_REVIEW = 10;

export type StudyKind = "learn" | "practice" | "review" | "final";

export type StudySettings = {
  /** Phút mỗi ngày theo thứ, 0 = Chủ nhật. 0 phút là ngày nghỉ. */
  dailyMin: number[];
  /** Khung giờ muốn học. Rỗng: mọi giờ rảnh trong hồ sơ. */
  frames: { from: string; to: string }[];
  sessionMin: number;
  breakMin: number;
  bufferPct: number;
  /** Số ngày từ lúc bắt đầu chương này tới lúc bắt đầu chương sau. null: linh hoạt. */
  paceDays: number | null;
  /** Số phút mỗi chương cần có khi nhịp cố định. null: cả quỹ giờ của khoảng đó. */
  paceGoalMin: number | null;
  /** Nhịp cố định mà xong sớm thì học luôn chương sau. */
  early: boolean;
  /** Xong chương trước mới sang chương sau. */
  finishFirst: boolean;
  /** Một bài được trải ra nhiều ngày. */
  splitDays: boolean;
  /** Được học trong ngày đã có kế hoạch của môn khác. */
  shareDays: boolean;
  /** Phần trăm của quỹ giờ. Luyện 0: không có phiên luyện. */
  practicePct: number;
  reviewPct: number;
  /** Ôn sau khi học xong bao nhiêu ngày. Rỗng: không ôn giãn cách. */
  reviewDays: number[];
  finalReview: boolean;
  /** Ôn sau mỗi `every` chương. */
  groupReview: { every: number; minutes: number } | null;
};

export type StudyTopic = {
  id: string;
  /** Chương chứa bài. Bài không nằm trong chương nào là chương của chính nó. */
  groupId: string;
  difficulty: "easy" | "medium" | "hard";
  importance: "low" | "medium" | "high";
  /** Thứ tự trong cả danh sách. */
  position: number;
  /** Các bài phải học trước. Bài không có trong kế hoạch thì được coi là đã học. */
  needs: string[];
  /** Người dùng tự nhập: giữ đúng số này, gồm cả luyện tập. */
  manualMin: number | null;
  /** Khi xếp lại: đúng phần còn phải làm. App không tự bớt: không đủ chỗ thì báo thiếu. */
  left: { learn: number; practice: number } | null;
  /** Ngày đã học xong, trước khi có kế hoạch này. Chỉ còn phần ôn. */
  learnedOn: string | null;
  /** Các mốc ôn còn lại. */
  reviewDays: number[];
};

export type StudyGroup = { id: string; importance: "low" | "medium" | "high"; position: number };

/** Phiên của chính kế hoạch này mà engine không được động tới: đã qua, đã khóa. */
export type KeptSession = Span & { topicId: string | null; kind: StudyKind };

export type StudyInput = {
  /** Phút từ epoch. Không xếp gì trước lúc này. */
  now: number;
  timezone: string;
  weekStart: number;
  startDate: string;
  endDate: string;
  /** Giờ bắt đầu thi: không phiên nào kết thúc sau đó. */
  examAt: number | null;
  settings: StudySettings;
  groups: StudyGroup[];
  topics: StudyTopic[];
  availability: Availability;
  /** Lịch cố định: sự kiện, buổi học, thi, họp. */
  fixed: { startAt: string; endAt: string }[];
  /** Phiên của các việc khác. `study`: thuộc một kế hoạch học khác. */
  blocks: (Span & { study: boolean })[];
  kept: KeptSession[];
  /** Giới hạn trong hồ sơ, tính trên mọi phiên. */
  dailyCapMin: number;
  weekendCapMin?: number;
  /** Khi xếp lại: chương cuối của những đợt ôn theo nhóm đã làm hay đang giữ. */
  reviewedGroups: string[];
  /** Khi xếp lại: số phút của buổi ôn tổng, 0 khi đã làm hay đang giữ. null: tính từ quỹ giờ. */
  finalMin: number | null;
  /** Đang xếp lại: nhịp chương chỉ còn quyết định ngày sớm nhất, nên chương trễ được học tiếp thay vì bị bỏ. */
  relaxed: boolean;
};

export type StudySession = Span & {
  topicId: string | null;
  kind: StudyKind;
  /** Các chương của một buổi ôn chung. Rỗng ở phiên của một bài. */
  groupIds: string[];
};

export type StudyShortage = { from: string; to: string; minutes: number; groupId: string | null };
export type StudyWeek = { from: string; to: string; plannedMin: number; missingMin: number };

export type StudyOption =
  | { kind: "more_hours"; dailyMin: number[]; paceGoalMin: number | null; addMin: number }
  | { kind: "add_weekday"; dailyMin: number[]; paceGoalMin: number | null; weekday: number }
  | { kind: "more_days"; endDate: string; addDays: number }
  | { kind: "less_content"; topicIds: string[] }
  | { kind: "slower_pace"; paceDays: number; paceGoalMin: number | null; endDate: string };

/** Dự kiến khi giữ nguyên cách học. */
export type StudyForecast = {
  /** Ngày học xong bài cuối. null: cả năm vẫn chưa xong. */
  date: string | null;
  /** Số phút học và luyện của mọi bài chưa học. */
  needMin: number;
  topics: { id: string; date: string | null }[];
  /** Dời ngày kết thúc tới đây thì mọi bài có chỗ. */
  endDate: string | null;
};

export type StudyResult = {
  sessions: StudySession[];
  topics: { id: string; learnMin: number; practiceMin: number; missingMin: number; learnedOn: string | null }[];
  groups: { id: string; startsOn: string; endsOn: string }[];
  weeks: StudyWeek[];
  shortages: StudyShortage[];
  missingMin: number;
  /** Số ngày có ít nhất một phiên. */
  studyDays: number;
  /** Giới hạn mỗi ngày trong hồ sơ thấp hơn giờ muốn học. */
  cappedByProfile: boolean;
};
