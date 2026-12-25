import { expect, test } from "vitest";
import { addDays, addMonths, dayLabel, localParts, monthWeeks, parseDate, parseTime, showDate } from "@/shared/time/local";

test("a typed date is day first, with any separator, or eight digits", () => {
  for (const text of ["28/12/2026", " 28-12-2026", "28.12.2026", "28 12 2026", "28122026"]) expect(parseDate(text)).toBe("2026-12-28");
  expect(parseDate("1/2/2026")).toBe("2026-02-01");
});

test("what is no date is refused, not guessed", () => {
  for (const text of ["", "28/12", "28/12/26", "29/02/2026", "31/04/2026", "2026-12-28", "00/01/2026", "1/13/2026", "1/1/1999", "1/1/2100", "mai"]) {
    expect(parseDate(text), text).toBeNull();
  }
  expect(parseDate("29/02/2028")).toBe("2028-02-29");
});

test("a typed time can be 14:30, 14h30, 1430 or just the hour", () => {
  for (const [text, time] of [["14:30", "14:30"], ["14h30", "14:30"], ["1430", "14:30"], ["9h", "09:00"], ["9", "09:00"], ["7.05", "07:05"], ["930", "09:30"]]) {
    expect(parseTime(text!), text).toBe(time);
  }
  for (const text of ["", "24:00", "12:60", "14:3", "2pm", "12345"]) expect(parseTime(text), text).toBeNull();
});

test("an instant is shown in the zone of the profile", () => {
  expect(localParts("2026-12-24T16:59:00.000Z", "Asia/Ho_Chi_Minh")).toEqual({ date: "2026-12-24", time: "23:59" });
  expect(localParts("2026-12-24T17:00:00.000Z", "Asia/Ho_Chi_Minh")).toEqual({ date: "2026-12-25", time: "00:00" });
  expect(localParts("2026-12-24T17:00:00.000Z", "America/New_York")).toEqual({ date: "2026-12-24", time: "12:00" });
});

test("days are named near today, and dated further away", () => {
  const today = "2026-12-30";
  expect(dayLabel("2026-12-30", today)).toBe("Hôm nay");
  expect(dayLabel("2026-12-31", today)).toBe("Ngày mai");
  expect(dayLabel("2026-12-29", today)).toBe("Hôm qua");
  expect(dayLabel("2026-12-27", today)).toBe("CN, 27/12");
  expect(dayLabel("2027-01-04", today)).toBe("T2, 04/01/2027");
  expect(showDate("2026-02-01")).toBe("01/02/2026");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
});

test("the weeks of a month start on the first day in the profile and are always six", () => {
  const monday = monthWeeks("2026-12-28", 1), sunday = monthWeeks("2026-12-28", 0);
  expect(monday).toHaveLength(6);
  expect(monday[0]).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  expect(sunday[0]![0]).toBe("2026-11-29");
});

test("a month further keeps the day, or takes the last one", () => {
  expect(addMonths("2026-12-28", 1)).toBe("2027-01-28");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2027-01-31", -2)).toBe("2026-11-30");
});
