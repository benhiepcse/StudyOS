import { addDays, showDate, weekdayOf, WEEKDAYS } from "@/shared/time/local";

/** `days`: 0 = Chủ nhật … 6 = Thứ bảy. */
export type RepeatRule = ({ kind: "daily" } | { kind: "weekly"; days: number[] }) & { /** Ngày cuối cùng. Thiếu thì lặp mãi. */ until?: string };

const matches = (rule: RepeatRule, date: string) => rule.kind === "daily" || rule.days.includes(weekdayOf(date));

/** Ngày đầu tiên đúng lịch, tính cả `from`. */
export function firstDate(rule: RepeatRule, from: string): string {
  let date = from;
  while (!matches(rule, date)) date = addDays(date, 1);
  return date;
}

/** Lần sau của việc có hạn ngày `due`, khi nó xong vào ngày `today`. Các lần đã lỡ được bỏ qua, chỉ còn lần gần nhất. */
export function nextDate(rule: RepeatRule, due: string, today: string): string {
  const after = addDays(due, 1);
  return firstDate(rule, after > today ? after : today);
}

/** Thứ Hai đứng đầu, Chủ nhật đứng cuối. */
export const sortDays = (days: number[]) => [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

/** Số buổi trong một khoảng ngày có cả hai đầu. */
export function countDates(rule: RepeatRule, from: string, to: string): number {
  let count = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) if (matches(rule, date)) count++;
  return count;
}

export const repeatText = (rule: RepeatRule) => `${daysText(rule)}${rule.until ? ` đến ${showDate(rule.until)}` : ""}`;
const daysText = (rule: RepeatRule) =>
  rule.kind === "daily" || new Set(rule.days).size === 7 ? "Lặp lại mỗi ngày" : `Lặp lại ${sortDays(rule.days).map((day) => WEEKDAYS[day]).join(", ")}`;
