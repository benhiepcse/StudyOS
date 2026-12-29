import { expect, test } from "vitest";
import { comparison, hourMarks, markText, periodName } from "@/modules/insights/text";

const week = (studiedMin: number, before: number, days = 7) => comparison({ period: "week", running: days < 7, studiedMin, previous: { studiedMin: before, days } });
test("the comparison names the period before, and says when only its first days count", () => {
  expect(week(200, 120)).toBe("Nhiều hơn tuần trước 1 giờ 20");
  expect(week(30, 75, 3)).toBe("Ít hơn tuần trước 45 phút (so 3 ngày đầu tuần)");
  expect(week(60, 60)).toBe("Bằng tuần trước");
  expect(week(0, 0)).toBe("Tuần trước cũng chưa ghi giờ nào");
  expect(comparison({ period: "day", running: true, studiedMin: 20, previous: { studiedMin: 0, days: 1 } })).toBe("Nhiều hơn hôm trước 20 phút");
});

test.each([
  ["week", "2026-12-21", "2026-12-27", true, "Tuần này"], ["week", "2026-12-14", "2026-12-20", false, "Tuần trước"], ["week", "2026-12-07", "2026-12-13", false, "07/12 – 13/12/2026"],
  ["week", "2025-12-29", "2026-01-04", false, "29/12/2025 – 04/01/2026"],
  ["day", "2026-12-25", "2026-12-25", true, "Hôm nay"], ["day", "2026-12-24", "2026-12-24", false, "Hôm qua"], ["day", "2026-12-20", "2026-12-20", false, "Chủ nhật, 20/12/2026"],
] as const)("%s %s to %s is called %s", (period, from, to, running, name) => {
  expect(periodName({ period, from, to, running, today: "2026-12-25" })).toBe(name);
});
test("on the last day of a week the one before is still last week, and on the first day too", () => {
  for (const today of ["2026-12-21", "2026-12-27"]) expect(periodName({ period: "week", from: "2026-12-14", to: "2026-12-20", running: false, today })).toBe("Tuần trước");
  expect(periodName({ period: "week", from: "2026-12-07", to: "2026-12-13", running: false, today: "2026-12-21" })).toBe("07/12 – 13/12/2026");
});

test("the axis has round marks that hold the highest bar", () => {
  expect(hourMarks(0)).toEqual([0, 15]);
  expect(hourMarks(50)).toEqual([0, 15, 30, 45, 60]);
  expect(hourMarks(400)).toEqual([0, 120, 240, 360, 480]);
  expect(hourMarks(1440)).toEqual([0, 360, 720, 1080, 1440]);
  expect([0, 30, 60, 90].map(markText)).toEqual(["0", "30p", "1g", "1g30"]);
});
