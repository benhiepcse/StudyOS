import { expect, test } from "vitest";
import { type Clock, clockAt, clockMinutes, clockText, isLink, linkBody, linkOf, nameOf, newsBetween } from "@/modules/focus/clock";
import type { FocusDTO } from "@/modules/focus/domain";

const T0 = Date.parse("2026-12-25T02:00:00Z"), MIN = 60_000;
type Part = [kind: "focus" | "break", from: number, to: number | null];
const session = (mode: FocusDTO["mode"], parts: Part[], more: Partial<FocusDTO> = {}) => ({
  mode, state: parts.at(-1)![2] === null ? "running" : "paused", targetSec: mode === "countdown" ? 25 * 60 : null,
  cycle: mode === "pomodoro" ? { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 2 } : null,
  segments: parts.map(([kind, from, to]) => ({ kind, startAt: new Date(T0 + from * MIN).toISOString(), endAt: to === null ? null : new Date(T0 + to * MIN).toISOString() })), ...more,
}) as FocusDTO;
const at = (one: FocusDTO, minute: number) => clockAt(one, T0 + minute * MIN);

test("a countdown runs down, waits while it is stopped, and stands still at its end", () => {
  const running = session("countdown", [["focus", 0, null]]);
  expect(at(running, 10)).toMatchObject({ state: "running", leftMs: 15 * MIN, focusMs: 10 * MIN, share: 0.4, stoppedBy: null });
  expect(at(running, 900)).toMatchObject({ state: "paused", leftMs: 0, focusMs: 25 * MIN, share: 1, stoppedBy: "target" });
  const paused = session("countdown", [["focus", 0, 10]]);
  expect(at(paused, 50)).toEqual(at(paused, 500));
  expect(at(paused, 50)).toMatchObject({ state: "paused", leftMs: 15 * MIN, stoppedBy: null });
  // The estimate of the server's time can be a little behind the mark that was just made.
  expect(at(running, -1)).toMatchObject({ leftMs: 25 * MIN, focusMs: 0 });
});

test("Pomodoro goes over to a break, a long one after the last round, and then waits", () => {
  const first = session("pomodoro", [["focus", 0, null]]);
  expect(at(first, 27)).toMatchObject({ state: "running", phase: "break", round: 1, leftMs: 3 * MIN, share: 0.4 });
  expect(at(first, 31)).toMatchObject({ state: "paused", phase: "focus", round: 2, leftMs: 25 * MIN, stoppedBy: "break_over", focusMs: 25 * MIN });
  const second = session("pomodoro", [["focus", 0, 25], ["break", 25, 30], ["focus", 30, null]]);
  expect(at(second, 58)).toMatchObject({ phase: "break", round: 2, leftMs: 12 * MIN });
});

test("a stopwatch counts up and has no end", () => {
  const one = session("stopwatch", [["focus", 0, 10], ["focus", 12, null]]);
  expect(at(one, 17)).toMatchObject({ leftMs: null, share: null, focusMs: 15 * MIN });
  expect(at(one, 500)).toMatchObject({ stoppedBy: "idle", focusMs: 250 * MIN });
});

test.each<[Pick<Clock, "leftMs" | "focusMs">, string, number]>([
  [{ leftMs: 25 * MIN, focusMs: 0 }, "25:00", 25], [{ leftMs: 24 * MIN + 59_001, focusMs: 0 }, "25:00", 25], [{ leftMs: 59_000, focusMs: 0 }, "00:59", 1],
  [{ leftMs: 0, focusMs: 0 }, "00:00", 0], [{ leftMs: null, focusMs: 3_723_900 }, "1:02:03", 62], [{ leftMs: null, focusMs: 59_900 }, "00:59", 0],
])("%o is shown as %s", (clock, text, minutes) => {
  expect([clockText(clock), clockMinutes(clock)]).toEqual([text, minutes]);
});

test("the news: five minutes left, the end, a break, and nothing said twice", () => {
  const down = session("countdown", [["focus", 0, null]]), rounds = session("pomodoro", [["focus", 0, null]]), up = session("stopwatch", [["focus", 0, null]]);
  const news = (one: FocusDTO, from: number, to: number) => newsBetween(at(one, from), at(one, to));
  expect(news(down, 19.9, 20)).toBe("five_left");
  expect(news(down, 20, 20.1)).toBeNull();
  expect(news(down, 24.9, 25)).toBe("target");
  expect(news(down, 25, 26)).toBeNull();
  expect(news(down, 3, 600)).toBe("target"); // the computer slept over both marks
  expect(news(rounds, 24.9, 25)).toBe("break");
  expect(news(rounds, 29.9, 30)).toBe("break_over");
  expect(news(up, 239.9, 240)).toBe("idle");
  // Stopped by hand.
  expect(newsBetween(at(down, 3), at(session("countdown", [["focus", 0, 3]]), 3))).toBeNull();
});

test("what a session is for goes into one word and back", () => {
  const id = "11111111-2222-4333-8444-555555555555", none = { taskId: null, hubTaskId: null, lostTask: null, subjectId: null };
  expect(linkOf({ ...none, taskId: id, subjectId: "x" })).toBe(`task:${id}`);
  expect(linkOf({ ...none, hubTaskId: id })).toBe(`hub:${id}`);
  expect(linkOf({ ...none, subjectId: id })).toBe(`subject:${id}`);
  expect(linkOf({ ...none, lostTask: "own" })).toBe("lost");
  expect(linkOf(none)).toBe("none");
  expect(linkBody(`hub:${id}`)).toEqual({ hubTaskId: id });
  expect([linkBody("none"), linkBody("none", true)]).toEqual([{}, { taskId: null }]);
  expect([isLink(`subject:${id}`), isLink("none"), isLink(`goal:${id}`), isLink(["x"]), isLink(undefined)]).toEqual([true, false, false, false, false]);
});

test("a session is called after its task, what is left of it, or its subject", () => {
  const subjects = [{ id: "s", name: "Giải tích 2" }];
  expect(nameOf({ title: "Ôn chương 3", lostTask: null, subjectId: "s" }, subjects)).toBe("Ôn chương 3");
  expect(nameOf({ title: null, lostTask: "hub", subjectId: null }, subjects)).toBe("Task nhóm không còn xem được");
  expect(nameOf({ title: null, lostTask: null, subjectId: "s" }, subjects)).toBe("Giải tích 2");
  expect(nameOf({ title: null, lostTask: null, subjectId: null }, undefined)).toBe("Không gắn với việc nào");
});
