import { expect, it } from "vitest";
import { firstDate, nextDate, repeatText, type RepeatRule } from "@/modules/tasks/repeat";

const daily: RepeatRule = { kind: "daily" }, odd: RepeatRule = { kind: "weekly", days: [1, 3, 5] };
// 28/12/2026 là thứ Hai.
it.each<[string, RepeatRule, string, string, string]>([
  ["mỗi ngày, xong đúng hạn", daily, "2026-12-28", "2026-12-28", "2026-12-29"],
  ["mỗi ngày, qua năm mới", daily, "2026-12-31", "2026-12-31", "2027-01-01"],
  ["mỗi ngày, xong sớm", daily, "2026-12-30", "2026-12-28", "2026-12-31"],
  ["mỗi ngày, xong trễ: hôm nay vẫn còn việc của hôm nay", daily, "2026-12-27", "2026-12-28", "2026-12-28"],
  ["mỗi ngày, bỏ cả tuần: chỉ còn một lần", daily, "2026-12-20", "2026-12-28", "2026-12-28"],
  ["T2 T4 T6, xong thứ Hai", odd, "2026-12-28", "2026-12-28", "2026-12-30"],
  ["T2 T4 T6, xong thứ Sáu, qua tháng và năm", odd, "2027-01-01", "2027-01-01", "2027-01-04"],
  ["T2 T4 T6, bỏ hai lần, xong thứ Năm", odd, "2026-12-28", "2026-12-31", "2027-01-01"],
  ["Chủ nhật, qua tháng Hai năm thường", { kind: "weekly", days: [0] }, "2027-02-28", "2027-02-28", "2027-03-07"],
  ["mỗi ngày, năm nhuận", daily, "2028-02-28", "2028-02-28", "2028-02-29"],
])("%s", (_, rule, due, today, expected) => expect(nextDate(rule, due, today)).toBe(expected));

it("lần đầu là ngày gần nhất đúng lịch, tính cả hôm nay", () => {
  expect(firstDate(odd, "2026-12-28")).toBe("2026-12-28");
  expect(firstDate(odd, "2026-12-29")).toBe("2026-12-30");
});

it("câu mô tả", () => {
  expect(repeatText(daily)).toBe("Lặp lại mỗi ngày");
  expect(repeatText({ kind: "weekly", days: [0, 5, 1] })).toBe("Lặp lại T2, T6, CN");
  expect(repeatText({ kind: "weekly", days: [0, 1, 2, 3, 4, 5, 6] })).toBe("Lặp lại mỗi ngày");
});
