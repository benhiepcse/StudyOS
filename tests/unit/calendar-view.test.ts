import { expect, test } from "vitest";
import type { CalendarItem } from "@/modules/calendar/domain";
import { daysBetween, filtered, hourFrom, moveBody, readView, step, viewQuery, viewRange, viewTitle, VIEWS, onlyThisOne } from "@/modules/calendar/calendarView";

const ZONE = "Asia/Ho_Chi_Minh";
const item = (more: Partial<CalendarItem> = {}): CalendarItem => ({
  key: "event:1", kind: "event", source: "event", sourceId: "1", version: 3, title: "Họp", startAt: "2035-01-08T02:00:00.000Z", endAt: "2035-01-08T03:00:00.000Z",
  subjectId: null, color: null, location: null, locked: false, moved: false, conflict: null, completed: false, taskId: null, hubTaskId: null, hub: null, originalDate: null, timezone: null, studyPlanId: null, studyKind: null, ...more,
});
const session = (more = {}) => item({ key: "series:s:2035-01-08", source: "series", sourceId: "s", kind: "class", originalDate: "2035-01-08", timezone: ZONE, ...more });

test("each view asks for whole weeks of the profile, and never for more than the 42 days that sessions allow", () => {
  expect(viewRange("day", "2026-12-30", 1)).toEqual({ from: "2026-12-30", to: "2026-12-30" });
  expect(viewRange("week", "2026-12-30", 1)).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  expect(viewRange("week", "2026-12-30", 0)).toEqual({ from: "2026-12-27", to: "2027-01-02" });
  expect(viewRange("month", "2026-12-30", 1)).toEqual({ from: "2026-11-30", to: "2027-01-10" });
  expect(viewRange("agenda", "2026-12-30", 1)).toEqual({ from: "2026-12-30", to: "2027-01-26" });
  for (const view of VIEWS) for (const weekStart of [0, 1, 6]) for (const date of ["2026-02-01", "2026-03-31", "2028-02-29"]) {
    const { from, to } = viewRange(view, date, weekStart);
    expect(from <= date && date <= to).toBe(true);
    expect(daysBetween(from, to) + 1).toBeLessThanOrEqual(42);
  }
});

test("back and forward go by what the view shows; a month that is too short does not skip one", () => {
  expect(step("day", "2026-12-31", 1)).toBe("2027-01-01");
  expect(step("week", "2026-12-31", -1)).toBe("2026-12-24");
  expect(step("month", "2026-01-31", 1)).toBe("2026-02-28");
  expect(step("agenda", "2026-12-01", 1)).toBe("2026-12-29");
});

test("titles", () => {
  expect(viewTitle("day", "2026-12-28", 1)).toBe("Thứ Hai, 28/12/2026");
  expect(viewTitle("week", "2026-12-28", 1)).toBe("28/12/2026 – 03/01/2027");
  expect(viewTitle("week", "2026-12-23", 1)).toBe("21/12 – 27/12/2026");
  expect(viewTitle("month", "2026-12-28", 1)).toBe("Tháng 12, 2026");
});

test("the address holds the view, the day and the filters; what is not valid is left out", () => {
  const read = (query: string) => readView(new URLSearchParams(query));
  expect(read("")).toEqual({ view: null, day: null, kinds: [], subjects: [] });
  expect(read("view=year&day=2026-02-31&kinds=class,x&subjects=")).toEqual({ view: null, day: null, kinds: ["class"], subjects: [] });
  const full = { view: "week", day: "2026-12-28", kinds: ["class", "exam"], subjects: ["a", "b"] } as const;
  expect(read(viewQuery({ ...full, kinds: [...full.kinds], subjects: [...full.subjects] }))).toEqual(full);
  expect(viewQuery({ view: null, day: null, kinds: [], subjects: [] })).toBe("");
});

test("filters: nothing chosen shows everything, a subject hides what has none", () => {
  const items = [item(), item({ kind: "class", subjectId: "a" }), item({ kind: "exam", subjectId: "a" })];
  expect(filtered(items, [], [])).toHaveLength(3);
  expect(filtered(items, ["exam", "event"], [])).toHaveLength(2);
  expect(filtered(items, [], ["a"])).toHaveLength(2);
  expect(filtered(items, ["exam"], ["a"])).toEqual([items[2]]);
});

test("an empty slot starts one hour there, also over midnight", () => {
  expect(hourFrom("2035-01-08", "14:30")).toEqual({ start: { date: "2035-01-08", time: "14:30" }, end: { date: "", time: "15:30" } });
  expect(hourFrom("2035-01-08", "23:30")).toEqual({ start: { date: "2035-01-08", time: "23:30" }, end: { date: "2035-01-09", time: "00:30" } });
});

test("a drag sends the time of the profile for an event, and of the rule for a session", () => {
  const to = { startAt: "2035-01-09T07:00:00.000Z", endAt: "2035-01-09T08:30:00.000Z" };
  const when = { start: { date: "2035-01-09", time: "14:00" }, end: { date: "2035-01-09", time: "15:30" } };
  expect(moveBody(item(), to, "one", ZONE)).toEqual(when);
  expect(moveBody(session(), to, "one", "America/Los_Angeles")).toEqual({ scope: "one", occurrenceDate: "2035-01-08", patch: when });
  const rule = { weekday: 2, localStart: "14:00", localEnd: "15:30" };
  expect(moveBody(session(), to, "following", ZONE)).toEqual({ scope: "following", occurrenceDate: "2035-01-08", patch: rule });
  expect(moveBody(session(), to, "all", ZONE)).toEqual({ scope: "all", patch: rule });
});

test("a weekly rule can only follow a session that stays in its week and on one day", () => {
  const at = (startAt: string, endAt: string) => onlyThisOne(session(), { startAt, endAt }, 1);
  expect(at("2035-01-14T02:00:00Z", "2035-01-14T03:00:00Z")).toBe(false); // Sunday of the same week
  expect(at("2035-01-15T02:00:00Z", "2035-01-15T03:00:00Z")).toBe(true);
  expect(at("2035-01-08T16:00:00Z", "2035-01-08T17:30:00Z")).toBe(true); // ends after midnight
  expect(onlyThisOne(session(), { startAt: "2035-01-14T02:00:00Z", endAt: "2035-01-14T03:00:00Z" }, 0)).toBe(true); // weeks from Sunday
});
