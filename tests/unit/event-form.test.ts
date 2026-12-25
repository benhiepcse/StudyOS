import { describe, expect, test } from "vitest";
import type { Clash, EventDTO } from "@/modules/calendar/domain";
import {
  addSession, changeDates, clashLines, copyDates, eventInput, eventProblems, newTimetable, readEvent, ruleProblems, sessionDates, sessionOf, timetableInput,
  timetableProblems, whenInput, type SeriesDetail, type TimetableValues,
} from "@/modules/calendar/eventForm";
import { expandSeries } from "@/modules/calendar/series";

const ZONE = "Asia/Ho_Chi_Minh";
const EXAM: EventDTO = {
  id: "e", subjectId: "s", kind: "exam", title: "Thi giữa kỳ", startAt: "2027-01-08T01:00:00.000Z", endAt: "2027-01-08T02:30:00.000Z", locked: true, location: null, notes: null, version: 3,
};
const SERIES: SeriesDetail = {
  id: "r", subjectId: "s", kind: "class", title: "Toán", weekday: 1, localStart: "07:30", localEnd: "09:30", timezone: ZONE, startDate: "2026-12-01", endDate: "2027-01-25",
  intervalWeeks: 1, location: "A2-301", notes: null, version: 1, exceptions: [],
};
const problemsOf = (found: Record<string, string | undefined>) => Object.keys(found).filter((field) => found[field]);

describe("the event form", () => {
  test("reads times in the zone of the profile, with the end date only when it is another day", () => {
    expect(readEvent(EXAM, ZONE)).toMatchObject({ start: { date: "2027-01-08", time: "08:00" }, end: { date: "", time: "09:30" }, subjectId: "s", location: "" });
    expect(readEvent({ ...EXAM, endAt: "2027-01-08T18:00:00.000Z" }, ZONE).end).toEqual({ date: "2027-01-09", time: "01:00" });
  });

  test("an exam starts locked, anything else does not, and start values win", () => {
    expect(readEvent(null, ZONE)).toMatchObject({ kind: "class", locked: false });
    expect(readEvent(null, ZONE, { kind: "exam", title: "Thi" })).toMatchObject({ kind: "exam", locked: true, title: "Thi" });
    expect(readEvent(null, ZONE, { kind: "exam", locked: false }).locked).toBe(false);
  });

  test("a new start day takes an end on the same day along; the other fields are not sent", () => {
    const values = { ...readEvent(EXAM, ZONE), start: { date: "2027-01-09", time: "08:00" } };
    expect(eventInput({ start: values.start }, values)).toEqual({ start: { date: "2027-01-09", time: "08:00" }, end: { date: "2027-01-09", time: "09:30" } });
    expect(eventInput({ subjectId: "none", title: "x" }, values)).toEqual({ subjectId: null, title: "x" });
  });

  test("an event that becomes an exam says whether it is locked, or the server would lock it", () => {
    const values = readEvent({ ...EXAM, kind: "other", locked: false }, ZONE);
    expect(eventInput({ kind: "exam" }, { ...values, kind: "exam" })).toEqual({ kind: "exam", locked: false });
  });

  test("points out what is missing, and an end that is not after the start", () => {
    expect(problemsOf(eventProblems(readEvent(null, ZONE)))).toEqual(["title", "start.date", "start.time", "end.time"]);
    const at = (start: [string, string], end: [string, string]) =>
      problemsOf(eventProblems({ ...readEvent(EXAM, ZONE), start: { date: start[0], time: start[1] }, end: { date: end[0], time: end[1] } }));
    expect(at(["2027-01-08", "09:00"], ["", "09:00"])).toEqual(["end.time"]);
    expect(at(["2027-01-08", "22:00"], ["2027-01-09", "01:00"])).toEqual([]);
    expect(at(["2027-01-08", "09:00"], ["2027-01-07", "10:00"])).toEqual(["end.date"]);
    expect(at(["2027-01-08", "9:3"], ["", "10:00"])).toEqual(["start.time"]);
  });
});

describe("the sessions of a rule", () => {
  test("fall on the same days as on the server", () => {
    for (const weekday of [0, 1, 3, 6]) for (const intervalWeeks of [1, 2, 3]) for (const startDate of ["2026-12-01", "2026-12-07", "2027-03-27"]) {
      const rule = { ...SERIES, weekday, intervalWeeks, startDate, endDate: "2027-06-07", timezone: "Europe/London" };
      expect(sessionDates(rule)).toEqual(expandSeries(rule, []).map((item) => item.originalDate));
    }
    expect(sessionDates({ ...SERIES, endDate: "2026-12-06" })).toEqual([]);
  });

  test("a moved one shows its own time, one with only another room is not moved, a cancelled one shows its normal time", () => {
    const at = { occurrenceDate: "2026-12-07", location: null };
    const read = (exception: object) => sessionOf({ ...SERIES, exceptions: [{ ...at, startAt: null, endAt: null, action: "moved", ...exception } as SeriesDetail["exceptions"][0]] }, "2026-12-07");
    expect(read({ startAt: "2026-12-08T08:30:00+00:00", endAt: "2026-12-08T10:30:00+00:00", location: "" }))
      .toEqual({ originalDate: "2026-12-07", state: "moved", start: { date: "2026-12-08", time: "15:30" }, end: { date: "", time: "17:30" }, location: null });
    expect(read({ startAt: "2026-12-07T00:30:00+00:00", endAt: "2026-12-07T02:30:00+00:00", location: "B1" })).toMatchObject({ state: "normal", location: "B1" });
    const cancelled = read({ action: "cancelled" });
    expect(cancelled).toMatchObject({ state: "cancelled", location: "A2-301" });
    expect(whenInput(cancelled)).toEqual({ start: { date: "2026-12-07", time: "07:30" }, end: { date: "2026-12-07", time: "09:30" } });
  });
});

describe("the timetable form", () => {
  const rule = { weekday: "1", localStart: "07:30", localEnd: "09:30", intervalWeeks: "1", location: "A2" };
  const term = { startDate: "2026-12-01", endDate: "2027-03-31" };
  const values: TimetableValues = { ...newTimetable("s", "Toán"), ...term, sessions: [{ key: 0, ...rule, ...term }, { key: 1, ...rule, ...term, weekday: "4", startDate: "2026-12-08" }] };

  test("common dates go to the sessions that follow them, and to all when copied", () => {
    const next = changeDates(values, { endDate: "2027-04-30" });
    expect(next.sessions!.map(({ startDate, endDate }) => [startDate, endDate])).toEqual([["2026-12-01", "2027-04-30"], ["2026-12-08", "2027-03-31"]]);
    expect(copyDates(values).map(({ startDate }) => startDate)).toEqual(["2026-12-01", "2026-12-01"]);
  });

  test("another session keeps time and room, and asks for its day", () => {
    expect(addSession(values).at(-1)).toEqual({ key: 2, ...rule, ...term, weekday: "" });
  });

  test("a wrong common date is told once; a session with its own dates is told at the session", () => {
    expect(problemsOf(timetableProblems({ ...newTimetable(), title: "Toán" }))).toEqual(["startDate", "endDate", "sessions.0.weekday", "sessions.0.localStart", "sessions.0.localEnd"]);
    expect(problemsOf(timetableProblems(values))).toEqual([]);
    const own = { ...values, startDate: "", endDate: "", sessions: [values.sessions[0]!] };
    expect(problemsOf(timetableProblems(own))).toEqual([]);
    const late = { ...values, sessions: [values.sessions[0]!, { ...values.sessions[1]!, startDate: "2027-04-01" }] };
    expect(problemsOf(timetableProblems(late))).toEqual(["sessions.1.endDate"]);
  });

  test("sends numbers for the numbers, and no keys", () => {
    expect(timetableInput(values)).toEqual({
      title: "Toán", kind: "class", subjectId: "s", notes: "",
      sessions: [{ ...rule, ...term, weekday: 1, intervalWeeks: 1 }, { ...rule, ...term, startDate: "2026-12-08", weekday: 4, intervalWeeks: 1 }],
    });
  });

  test("dates without any session, and an end before the start, are pointed out", () => {
    expect(problemsOf(ruleProblems({ ...rule, startDate: "2026-12-01", endDate: "2026-12-02" }))).toEqual(["endDate"]);
    expect(problemsOf(ruleProblems({ ...rule, ...term, localEnd: "07:30" }))).toEqual(["localEnd"]);
  });
});

test("a clash says what and when, once for two sessions that were saved together", () => {
  const clash = (itemId: string, id: string, more = {}): Clash =>
    ({ itemId, id, type: "series", title: "Vật lý", startAt: "2026-12-28T01:00:00.000Z", endAt: "2026-12-28T03:00:00.000Z", count: 1, ...more });
  expect(clashLines([clash("a", "b"), clash("b", "a"), clash("a", "c", { type: "event", title: "Họp", count: 3 })], ZONE).map(({ what, when }) => `${what}: ${when}`)).toEqual([
    "Buổi học “Vật lý”: T2, 28/12/2026, 08:00–10:00",
    "Sự kiện “Họp”: T2, 28/12/2026, 08:00–10:00, và 2 lần nữa",
  ]);
});
