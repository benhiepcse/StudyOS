import type { HubRef } from "@/modules/calendar/domain";

// Hàm thuần, chạy được ở cả trình duyệt. Mọi thời điểm là mili giây; `now` luôn được đưa vào.

export const FOCUS_MODES = ["countdown", "stopwatch", "pomodoro"] as const;
export type FocusMode = (typeof FOCUS_MODES)[number];
export const FOCUS_ACTIONS = ["pause", "resume", "skip_break", "finish", "cancel"] as const;
export type FocusAction = (typeof FOCUS_ACTIONS)[number];
export type Phase = "focus" | "break";
/** Sau `rounds` vòng học thì nghỉ dài. */
export type Cycle = { focusMin: number; breakMin: number; longBreakMin: number; rounds: number };

/** Một đoạn học hoặc nghỉ. `endAt` null: đang chạy. `id` chỉ có ở đoạn đã lưu. */
export type Segment = { id?: string; kind: Phase; startAt: number; endAt: number | null };
/** Các đoạn theo thứ tự thời gian. Khi `running`, chỉ đoạn cuối đang mở; khi khác thì không đoạn nào mở. */
export type Timer = { mode: FocusMode; state: "running" | "paused" | "done"; targetSec: number | null; cycle: Cycle | null; segments: Segment[] };

const MINUTE = 60_000;
/** Bấm giờ mà chừng này không có lệnh nào thì chốt, và hỏi "Bạn còn học không?". */
export const IDLE_LIMIT_MS = 4 * 60 * MINUTE;

export type FocusDTO = {
  id: string;
  version: number;
  /** Giờ server lúc trả lời, để trình duyệt vẽ tiếp mà không tin đồng hồ của máy. */
  now: string;
  mode: FocusMode;
  /** `timer`: đồng hồ. `manual`: "Ghi giờ đã học". */
  source: "timer" | "manual";
  state: Timer["state"];
  /** Đang học hay nghỉ; khi dừng thì là phần sẽ chạy nếu bấm tiếp tục. */
  phase: Phase;
  /** Vòng Pomodoro, từ 1. Kiểu khác luôn là 1. */
  round: number;
  /** Lúc phần đang chạy tự hết. null khi đang dừng hoặc bấm giờ. */
  phaseEndsAt: string | null;
  /** Số giây còn lại của phần này, tính tại `now`. null khi bấm giờ. Đếm ngược đã đủ giờ là 0. */
  leftSec: number | null;
  /** Giờ học đã có tại `now`, không gồm lúc dừng và nghỉ. */
  focusSec: number;
  /** Phiên tự dừng vì: đếm ngược đủ giờ; hết giờ nghỉ; bấm giờ 4 giờ liền. null khi người dùng tự dừng, hoặc không dừng. */
  stoppedBy: "target" | "break_over" | "idle" | null;
  targetSec: number | null;
  cycle: Cycle | null;
  startedAt: string;
  endedAt: string | null;
  segments: { kind: Phase; startAt: string; endAt: string | null }[];
  /** Nhiều nhất một trong hai mã task. `title` là tên task, null khi không gắn task hoặc không còn xem được. */
  taskId: string | null;
  hubTaskId: string | null;
  hub: HubRef | null;
  title: string | null;
  /** Môn của task, hoặc môn được chọn thẳng. */
  subjectId: string | null;
  /** Từng gắn với một task mà nay không còn xem được: `hub` là "Task nhóm không còn xem được", `own` là task đã xóa. */
  lostTask: "hub" | "own" | null;
  /** Số phút đã trừ vào thời gian còn lại của task. */
  appliedMin: number;
};

const lengthOf = ({ startAt, endAt }: Segment, now: number) => (endAt ?? now) - startAt;

/** Tổng giờ học tính đến `now`. */
export const focusMs = (segments: Segment[], now: number): number =>
  segments.reduce((sum, segment) => sum + (segment.kind === "focus" ? lengthOf(segment, now) : 0), 0);

/**
 * Phần đang chạy, hoặc phần sẽ chạy nếu đang dừng, và độ dài còn lại của nó tính từ lúc đoạn đang mở bắt đầu. `leftMs` null:
 * không có đích.
 */
export function progress({ mode, targetSec, cycle, segments }: Omit<Timer, "state">): { phase: Phase; leftMs: number | null; round: number } {
  const open = segments.at(-1)?.endAt === null ? segments.at(-1)! : null, closed = open ? segments.slice(0, -1) : segments;
  const done = focusMs(closed, 0);
  if (mode === "stopwatch") return { phase: "focus", leftMs: null, round: 1 };
  if (mode === "countdown") return { phase: "focus", leftMs: Math.max(0, targetSec! * 1000 - done), round: 1 };
  const { focusMin, breakMin, longBreakMin, rounds } = cycle!;
  const full = focusMin * MINUTE, finished = Math.floor(done / full), inRound = done % full;
  // Đoạn học đang mở ngay sau một vòng đã đủ: giờ nghỉ đã được bỏ qua.
  if (finished > 0 && inRound === 0 && open?.kind !== "focus") {
    const rest = (finished % rounds === 0 ? longBreakMin : breakMin) * MINUTE;
    const rested = closed.slice(closed.findLastIndex(({ kind }) => kind === "focus") + 1).reduce((sum, one) => sum + lengthOf(one, 0), 0);
    if (rested < rest) return { phase: "break", leftMs: rest - rested, round: finished };
  }
  return { phase: "focus", leftMs: full - inRound, round: finished + 1 };
}

/**
 * Chốt những đoạn đã qua đích, tại đúng giờ của đích chứ không phải `now`. Kết quả phụ thuộc vào `now` nhưng không phụ thuộc
 * vào việc đã chốt bao nhiêu lần trước đó, nên GET chỉ cần tính, còn lệnh ghi kế tiếp mới lưu.
 * Hết vòng học thì giờ nghỉ tự chạy; hết giờ nghỉ thì phiên dừng chờ, không tự ghi thêm giờ học.
 */
export function settle<T extends Timer>(timer: T, now: number): T {
  const segments = timer.segments.map((segment) => ({ ...segment }));
  let { state } = timer;
  while (state === "running") {
    const open = segments.at(-1)!;
    const end = open.startAt + (progress({ ...timer, segments }).leftMs ?? IDLE_LIMIT_MS);
    if (now < end) break;
    open.endAt = end;
    if (timer.mode === "pomodoro" && open.kind === "focus") segments.push({ kind: "break", startAt: end, endAt: null });
    else state = "paused";
  }
  return { ...timer, state, segments };
}

/** Áp một lệnh lên phiên đã được `settle` ở `now`. null: lệnh không hợp lúc này. `cancel` không qua đây. */
export function act<T extends Timer>(timer: T, action: Exclude<FocusAction, "cancel">, now: number): T | null {
  const running = timer.state === "running";
  const stopped = timer.segments.map((segment) => (segment.endAt === null ? { ...segment, endAt: now } : segment));
  const run = (kind: Phase): T => ({ ...timer, state: "running", segments: [...stopped, { kind, startAt: now, endAt: null }] });
  const { phase, leftMs } = progress(timer);
  if (timer.state === "done") return null;
  switch (action) {
    // Bấm dừng đúng lúc phiên vừa tự dừng: kết quả vẫn là điều người dùng muốn.
    case "pause": return { ...timer, state: "paused", segments: stopped };
    case "resume": return running || leftMs === 0 ? null : run(phase);
    case "skip_break": return phase === "break" ? run("focus") : null;
    case "finish": return { ...timer, state: "done", segments: stopped };
  }
}

export function stoppedBy(timer: Timer): FocusDTO["stoppedBy"] {
  if (timer.state !== "paused") return null;
  const last = timer.segments.at(-1)!, { phase, leftMs } = progress(timer);
  if (timer.mode === "countdown") return leftMs === 0 ? "target" : null;
  if (timer.mode === "stopwatch") return lengthOf(last, 0) >= IDLE_LIMIT_MS ? "idle" : null;
  return last.kind === "break" && phase === "focus" ? "break_over" : null;
}

/** Bớt giờ học còn đúng `minutes` phút, bỏ từ cuối phiên. Trả các đoạn được giữ; `minutes` không được nhiều hơn giờ đang có. */
export function trim(segments: Segment[], minutes: number): Segment[] {
  const kept: Segment[] = [];
  let left = minutes * MINUTE;
  for (const segment of segments) {
    if (left <= 0) break;
    if (segment.kind === "focus") {
      const length = Math.min(left, lengthOf(segment, 0));
      left -= length;
      kept.push({ ...segment, endAt: segment.startAt + length });
    } else kept.push(segment);
  }
  return kept;
}
