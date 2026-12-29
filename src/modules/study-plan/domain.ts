import type { SubjectDTO } from "@/modules/academic/service";
import type { TaskStatus } from "@/modules/tasks/domain";
import type { StudyForecast, StudyOption, StudyResult } from "./engine/types";
import type { StudyPlanSettings } from "./schema";

export type { StudyOption, StudyResult } from "./engine/types";

/** Trên lịch: `group` là buổi ôn sau vài chương, `final` là buổi ôn tổng. */
export type BlockKind = "learn" | "practice" | "review" | "group" | "final";
export type Outcome = "done" | "partial" | "missed";
export type Rating = "good" | "partial" | "forgot";

/** Hết phiên mà không trả lời trong thời gian này thì tính là chưa học. */
export const ANSWER_HOURS = 24;

/** `waiting`: đã hết giờ, đang chờ người dùng trả lời. Hết giờ không bao giờ tự thành đã học. */
export type SessionState = "upcoming" | "now" | "waiting" | Outcome;
export type SessionDTO = {
  id: string; taskId: string; kind: BlockKind; startAt: string; endAt: string; locked: boolean; version: number;
  state: SessionState;
  /** Người dùng đã tự trả lời. Lỡ vì quá 24 giờ thì false, và vẫn trả lời lại được. */
  answered: boolean;
  missingMin: number | null; recallNote: string | null; recallRating: Rating | null;
};

export type ItemDTO = {
  taskId: string; title: string; status: TaskStatus; taskVersion: number;
  kind: "lesson" | "group" | "final";
  /** null: bài đã bị xóa khỏi môn, chỉ còn task. */
  topicId: string | null;
  chapterId: string | null; chapterName: string | null;
  position: number;
  learnMin: number; practiceMin: number;
  /** Số phút học và luyện đã làm được, theo câu trả lời. */
  doneMin: number;
  /** Phần học còn thiếu mà lịch chưa có chỗ. */
  behindMin: number;
  learned: boolean; mastered: boolean;
  nextReviewAt: string | null;
};

export type Attention = {
  /** Phần học chưa có chỗ trên lịch. */
  behindMin: number;
  /** Số phiên đã lỡ, hoặc học chưa đủ, mà chưa được bù. */
  missed: number;
  /** Xếp lại ngay bây giờ thì có đủ chỗ trước ngày kết thúc không. */
  fits: boolean;
  /** Đáng nhắc: lỡ từ hai phiên, hoặc phần còn lại không vừa. */
  suggest: boolean;
};

export type StudyPlanDTO = {
  id: string; title: string;
  subjectId: string; subjectName: string; color: SubjectDTO["color"];
  examId: string | null; examAt: string | null;
  startDate: string; endDate: string; settings: StudyPlanSettings;
  state: "active" | "archived";
  /** Đã qua ngày kết thúc. */
  ended: boolean;
  version: number;
  items: ItemDTO[]; sessions: SessionDTO[]; attention: Attention;
};

export type StudyPlanSummary = Pick<StudyPlanDTO, "id" | "title" | "subjectId" | "subjectName" | "color" | "examId" | "examAt" | "startDate" | "endDate" | "ended"> & {
  lessons: number; learned: number; doneMin: number; plannedMin: number; behindMin: number; missed: number; nextAt: string | null;
  /** Task của các bài, để không chọn lại chúng cho kế hoạch khác. */
  taskIds: string[];
};

/** Phiên vừa hết mà người dùng chưa trả lời, mới nhất trước. */
export type PendingSession = Pick<SessionDTO, "id" | "taskId" | "kind" | "startAt" | "endAt" | "version"> & { title: string; planId: string; planTitle: string; note: string | null };
export type PendingDTO = { sessions: PendingSession[]; plans: { id: string; title: string; missed: number; behindMin: number }[] };

export type PreviewLesson = { id: string; name: string; chapterId: string; minutes: number | null };
export type PreviewDTO = {
  /** Gửi lại cả hai khi xác nhận. */
  now: string; hash: string;
  timezone: string;
  result: StudyResult; options: StudyOption[];
  /** Chỉ có khi còn thiếu giờ. */
  forecast: StudyForecast | null;
  lessons: PreviewLesson[]; chapters: { id: string; name: string }[];
  examAt: string | null;
  /** "Bài A" cần "Bài B" học trước, mà B chưa học và không nằm trong kế hoạch. */
  outside: { lesson: string; needs: string }[];
};

export type TemplateDTO = { id: string; name: string; settings: StudyPlanSettings; version: number };

const minutes = ({ startAt, endAt }: { startAt: string; endAt: string }) => (Date.parse(endAt) - Date.parse(startAt)) / 60_000;

export function stateOf({ startAt, endAt, outcome }: { startAt: string; endAt: string; outcome: Outcome | null }, now: number): SessionState {
  if (outcome) return outcome;
  if (now < Date.parse(startAt)) return "upcoming";
  if (now < Date.parse(endAt)) return "now";
  return now - Date.parse(endAt) < ANSWER_HOURS * 3_600_000 ? "waiting" : "missed";
}

/**
 * Số phút của phiên được tính vào phần đã học. Còn thiếu nhiều hơn cả phiên (bài khó hơn dự kiến) thì là số âm: phần phải học tăng lên.
 * Phiên đang chờ trả lời được tính tạm như đã học, để chưa hỏi xong thì chưa giục xếp lại.
 */
export function creditOf(session: Pick<SessionDTO, "startAt" | "endAt" | "state" | "missingMin">): number {
  if (session.state === "missed" || session.state === "upcoming") return 0;
  return minutes(session) - (session.state === "partial" ? session.missingMin! : 0);
}

const isWork = ({ kind }: { kind: BlockKind }) => kind === "learn" || kind === "practice";

/** Tiến độ của một task trong kế hoạch, từ các phiên của nó. */
export function progressOf(item: Pick<ItemDTO, "learnMin" | "practiceMin" | "learned" | "kind">, sessions: SessionDTO[]) {
  const mine = item.kind === "lesson" ? sessions.filter(isWork) : sessions;
  const planned = item.learnMin + item.practiceMin;
  const answered = mine.filter(({ state }) => state === "done" || state === "partial").reduce((sum, one) => sum + creditOf(one), 0);
  const covered = mine.reduce((sum, one) => sum + (one.state === "upcoming" ? minutes(one) : creditOf(one)), 0);
  const behindMin = item.learned ? 0 : Math.max(0, planned - covered);
  const lost = mine.filter(({ state }) => state === "missed" || state === "partial").length;
  // Ôn bị lỡ chỉ còn đáng kể khi sau đó không còn lần ôn nào.
  const reviews = item.kind === "lesson" ? sessions.filter(({ kind }) => kind === "review") : [];
  const lastDone = reviews.findLastIndex(({ state }) => state !== "missed");
  const lostReviews = item.learned ? reviews.slice(lastDone + 1).length : 0;
  return {
    doneMin: Math.max(0, item.learned ? planned : Math.min(planned, answered)),
    behindMin, missed: (behindMin ? lost : 0) + lostReviews,
    nextReviewAt: sessions.find(({ kind, state }) => !isWork({ kind }) && (state === "upcoming" || state === "now"))?.startAt ?? null,
  };
}

/** Mọi phần học và luyện của bài đã được trả lời là xong, và không còn phiên học nào phía sau. */
export function lessonFinished(item: Pick<ItemDTO, "learnMin" | "practiceMin" | "kind">, sessions: SessionDTO[]): boolean {
  const mine = item.kind === "lesson" ? sessions.filter(isWork) : sessions;
  const credit = mine.filter(({ state }) => state === "done" || state === "partial").reduce((sum, one) => sum + creditOf(one), 0);
  return mine.length > 0 && credit >= item.learnMin + item.practiceMin && !mine.some(({ state }) => state === "upcoming" || state === "now" || state === "waiting");
}

export const KIND_PREFIX: Record<BlockKind, string> = { learn: "", practice: "Luyện tập: ", review: "Ôn: ", group: "", final: "" };
