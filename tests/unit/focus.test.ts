import { describe, expect, it } from "vitest";
import { act, focusMs, IDLE_LIMIT_MS, progress, type Segment, settle, stoppedBy, type Timer, trim } from "@/modules/focus/domain";
import { newFocusInput } from "@/modules/focus/schema";

const MIN = 60_000, T0 = Date.parse("2026-12-25T01:00:00Z");
const at = (minutes: number) => T0 + minutes * MIN;
const timer = (over: Partial<Timer>): Timer =>
  ({ mode: "stopwatch", state: "running", targetSec: null, cycle: null, segments: [{ kind: "focus", startAt: T0, endAt: null }], ...over });
const countdown = (min: number) => timer({ mode: "countdown", targetSec: min * 60 });
const pomodoro = () => timer({ mode: "pomodoro", cycle: { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 4 } });
/** Như server: chốt rồi mới áp lệnh. */
const press = (one: Timer, action: Parameters<typeof act>[1], minute: number) => act(settle(one, at(minute)), action, at(minute));
const minutes = (one: Timer, now: number) => focusMs(one.segments, at(now)) / MIN;
const spans = ({ segments }: Timer) => segments.map(({ kind, startAt, endAt }) => [kind, (startAt - T0) / MIN, endAt === null ? null : (endAt - T0) / MIN]);

describe("giờ học", () => {
  it("học 10, dừng 2, học 5 là 15 phút", () => {
    const paused = press(timer({}), "pause", 10)!, again = press(paused, "resume", 12)!, done = press(again, "finish", 17)!;
    expect(minutes(done, 99)).toBe(15);
    expect(spans(done)).toEqual([["focus", 0, 10], ["focus", 12, 17]]);
    expect(done.state).toBe("done");
  });

  it("lệnh không hợp: tiếp tục khi đang chạy, bỏ qua giờ nghỉ khi đang học, mọi lệnh khi đã xong", () => {
    expect(press(timer({}), "resume", 1)).toBeNull();
    expect(press(timer({}), "skip_break", 1)).toBeNull();
    const done = press(timer({}), "finish", 5)!;
    for (const action of ["pause", "resume", "skip_break", "finish"] as const) expect(press(done, action, 6)).toBeNull();
  });
});

describe("đếm ngược", () => {
  it("máy ngủ cả đêm: chốt đúng đích, dừng chờ, không tiếp tục được", () => {
    const morning = settle(countdown(25), at(600));
    expect(spans(morning)).toEqual([["focus", 0, 25]]);
    expect([morning.state, stoppedBy(morning)]).toEqual(["paused", "target"]);
    expect(press(countdown(25), "resume", 600)).toBeNull();
    expect(minutes(press(countdown(25), "finish", 600)!, 600)).toBe(25);
  });

  it("đích tính trên giờ học, không tính lúc dừng; đúng tới từng mili giây", () => {
    const again = press(press(countdown(25), "pause", 10)!, "resume", 30)!;
    expect(settle(again, at(45) - 1).state).toBe("running");
    expect(spans(settle(again, at(45)))).toEqual([["focus", 0, 10], ["focus", 30, 45]]);
  });

  it("bấm dừng sau khi đã tự dừng: không lỗi, không thêm giờ", () => {
    expect(spans(press(countdown(25), "pause", 26)!)).toEqual([["focus", 0, 25]]);
  });
});

describe("Pomodoro", () => {
  it("hết vòng học thì nghỉ tự chạy, hết nghỉ thì dừng chờ, dù để bao lâu", () => {
    expect(spans(settle(pomodoro(), at(27)))).toEqual([["focus", 0, 25], ["break", 25, null]]);
    const night = settle(pomodoro(), at(600));
    expect(spans(night)).toEqual([["focus", 0, 25], ["break", 25, 30]]);
    expect([night.state, stoppedBy(night), minutes(night, 600)]).toEqual(["paused", "break_over", 25]);
    expect(progress(night)).toEqual({ phase: "focus", leftMs: 25 * MIN, round: 2 });
  });

  it("chốt một lần hay nhiều lần đều ra như nhau", () => {
    expect(settle(settle(settle(pomodoro(), at(26)), at(29)), at(600))).toEqual(settle(pomodoro(), at(600)));
  });

  it("bỏ qua giờ nghỉ thì vào vòng kế ngay; dừng giữa giờ nghỉ rồi tiếp tục thì nghỉ nốt", () => {
    expect(spans(press(pomodoro(), "skip_break", 26)!)).toEqual([["focus", 0, 25], ["break", 25, 26], ["focus", 26, null]]);
    const skipped = press(pomodoro(), "skip_break", 26)!;
    expect(progress(skipped)).toEqual({ phase: "focus", leftMs: 25 * MIN, round: 2 });
    expect(press(skipped, "skip_break", 26)).toBeNull();
    expect(spans(settle(skipped, at(52))).slice(2)).toEqual([["focus", 26, 51], ["break", 51, null]]);
    const paused = press(pomodoro(), "pause", 27)!;
    expect(progress(paused)).toEqual({ phase: "break", leftMs: 3 * MIN, round: 1 });
    expect(spans(press(paused, "skip_break", 40)!).at(-1)).toEqual(["focus", 40, null]);
    expect(spans(settle(press(paused, "resume", 40)!, at(99))).at(-1)).toEqual(["break", 40, 43]);
  });

  it("sau vòng thứ tư nghỉ dài, vòng thứ năm lại nghỉ ngắn", () => {
    let one = pomodoro(), now = 0;
    const rests: number[] = [];
    for (let round = 0; round < 5; round++) {
      one = settle(one, at(now += 100));
      const { startAt, endAt } = one.segments.at(-1)!;
      rests.push((endAt! - startAt) / MIN);
      one = press(one, "resume", now)!;
    }
    expect(rests).toEqual([5, 5, 5, 15, 5]);
  });
});

it("bấm giờ: 4 giờ liền không có lệnh nào thì chốt ở mốc 4 giờ, và học tiếp được", () => {
  const left = settle(timer({}), at(1000));
  expect([left.segments[0].endAt! - T0, left.state, stoppedBy(left)]).toEqual([IDLE_LIMIT_MS, "paused", "idle"]);
  expect(settle(press(left, "resume", 1000)!, at(1100)).state).toBe("running");
  expect(stoppedBy(press(timer({}), "pause", 10)!)).toBeNull();
});

it("bớt phút: bỏ từ cuối phiên, giữ giờ bắt đầu", () => {
  const all: Segment[] = [["focus", 0, 25], ["break", 25, 30], ["focus", 30, 55]].map(([kind, from, to]) =>
    ({ kind: kind as "focus", startAt: at(from as number), endAt: at(to as number) }));
  const kept = (n: number) => spans(timer({ segments: trim(all, n) }));
  expect(kept(40)).toEqual([["focus", 0, 25], ["break", 25, 30], ["focus", 30, 45]]);
  expect(kept(25)).toEqual([["focus", 0, 25]]);
  expect(kept(3)).toEqual([["focus", 0, 3]]);
});

it("đầu vào: số phút chỉ và luôn đi với đếm ngược; gắn nhiều nhất một thứ", () => {
  const id = "00000000-0000-4000-8000-000000000000", ok = (input: object) => newFocusInput.safeParse(input).success;
  expect([ok({ mode: "countdown", targetMin: 240 }), ok({ mode: "stopwatch" }), ok({ mode: "pomodoro", taskId: id, subjectId: null })]).toEqual([true, true, true]);
  for (const bad of [{ mode: "countdown" }, { mode: "countdown", targetMin: 241 }, { mode: "countdown", targetMin: 0 }, { mode: "stopwatch", targetMin: 5 },
    { mode: "stopwatch", taskId: id, subjectId: id }, { mode: "x" }]) expect(ok(bad), JSON.stringify(bad)).toBe(false);
});
