import { focusMs, progress, settle, stoppedBy, type FocusDTO, type Phase } from "./domain";

// Hàm thuần cho phần vẽ ở trình duyệt: từ các mốc của server và giờ server lúc này ra điều cần hiện. Không ghi gì.

export interface Clock {
  state: FocusDTO["state"];
  phase: Phase;
  round: number;
  /** null khi bấm giờ. */
  leftMs: number | null;
  focusMs: number;
  /** Phần đã qua của lượt này, 0 đến 1. null khi bấm giờ. */
  share: number | null;
  stoppedBy: FocusDTO["stoppedBy"];
}

const MINUTE = 60_000;

/** Phiên trông thế nào lúc `now` (giờ server). Tự chốt đúng như server, nên hết giờ thì dừng mà không phải hỏi lại. */
export function clockAt(session: Pick<FocusDTO, "mode" | "state" | "targetSec" | "cycle" | "segments">, now: number): Clock {
  const { mode, state, targetSec, cycle } = session;
  const segments = session.segments.map(({ kind, startAt, endAt }) => ({ kind, startAt: Date.parse(startAt), endAt: endAt === null ? null : Date.parse(endAt) }));
  const at = Math.max(now, segments.at(-1)!.startAt); // giờ ước lượng có thể chậm hơn mốc vừa bấm một chút
  const timer = settle({ mode, state, targetSec, cycle, segments }, at);
  const { phase, leftMs, round } = progress(timer);
  const open = timer.state === "running" ? timer.segments.at(-1)! : null;
  const left = leftMs === null ? null : open ? open.startAt + leftMs - at : leftMs;
  const full = cycle ? (phase === "focus" ? cycle.focusMin : round % cycle.rounds === 0 ? cycle.longBreakMin : cycle.breakMin) * MINUTE : (targetSec ?? 0) * 1000;
  return {
    state: timer.state, phase, round, leftMs: left, focusMs: focusMs(timer.segments, at),
    share: left === null ? null : Math.min(1, Math.max(0, 1 - left / full)), stoppedBy: stoppedBy(timer),
  };
}

/** 24:59, 1:02:03. Giờ còn lại làm tròn lên, giờ đã học làm tròn xuống. */
export function clockText({ leftMs, focusMs }: Pick<Clock, "leftMs" | "focusMs">): string {
  const seconds = leftMs === null ? Math.floor(focusMs / 1000) : Math.ceil(leftMs / 1000);
  const pad = (n: number) => String(n).padStart(2, "0"), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${pad(minutes)}:${pad(seconds % 60)}`;
}

/** Số phút cho tên tab và trình đọc màn hình: còn lại, hoặc đã học khi bấm giờ. */
export const clockMinutes = ({ leftMs, focusMs }: Pick<Clock, "leftMs" | "focusMs">): number =>
  leftMs === null ? Math.floor(focusMs / MINUTE) : Math.ceil(leftMs / MINUTE);

export type News = "five_left" | "break" | NonNullable<FocusDTO["stoppedBy"]>;
/** Điều đáng nói đã xảy ra giữa hai lần vẽ cùng một phiên. */
export function newsBetween(before: Clock, after: Clock): News | null {
  if (after.stoppedBy) return before.state === "running" ? after.stoppedBy : null;
  if (after.state !== "running") return null;
  if (before.phase === "focus" && after.phase === "break") return "break";
  const mark = 5 * MINUTE;
  return after.phase === "focus" && before.phase === "focus" && before.round === after.round && after.leftMs !== null && before.leftMs! > mark && after.leftMs <= mark ? "five_left" : null;
}

// Liên kết của phiên, dạng một chữ để làm giá trị của ô chọn và của địa chỉ trang -------------

export const NO_LINK = "none";
/** `lost`: từng gắn với một task không còn xem được. */
export const linkOf = ({ taskId, hubTaskId, lostTask, subjectId }: Pick<FocusDTO, "taskId" | "hubTaskId" | "lostTask" | "subjectId">): string =>
  taskId ? `task:${taskId}` : hubTaskId ? `hub:${hubTaskId}` : lostTask ? "lost" : subjectId ? `subject:${subjectId}` : NO_LINK;

const FIELDS: Record<string, string> = { task: "taskId", hub: "hubTaskId", subject: "subjectId" };
export const isLink = (value: unknown): value is string => typeof value === "string" && /^(task|hub|subject):[0-9a-f-]{36}$/.test(value);
/** Thân gửi đi. Không gắn gì thì rỗng, hoặc `{ taskId: null }` khi phải bỏ liên kết cũ. */
export function linkBody(link: string, clear = false): Record<string, string | null> {
  if (!isLink(link)) return clear ? { taskId: null } : {};
  const [kind, id] = link.split(":") as [string, string];
  return { [FIELDS[kind]!]: id };
}

export const LOST = { hub: "Task nhóm không còn xem được", own: "Task đã xóa" };
/** Phiên này là để làm gì. */
export const nameOf = ({ title, lostTask, subjectId }: Pick<FocusDTO, "title" | "lostTask" | "subjectId">, subjects: { id: string; name: string }[] | undefined): string =>
  title ?? (lostTask ? LOST[lostTask] : subjects?.find(({ id }) => id === subjectId)?.name ?? "Không gắn với việc nào");
