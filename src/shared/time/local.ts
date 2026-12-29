// Ngày giờ trong trình duyệt. Ngày là chữ "2026-12-28", giờ là "14:30", đúng dạng mà API nhận. Không dùng Temporal, vì
// Safari chưa có. Đổi ngày giờ thành thời điểm là việc của server (zone.ts).

const pad = (n: number) => String(n).padStart(2, "0");
const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (day: Date) => day.toISOString().slice(0, 10);

/** Năm mà server nhận. */
export const MIN_DATE = "2000-01-01", MAX_DATE = "2099-12-31";

export const addDays = (date: string, days: number) => iso(new Date(utc(date).getTime() + days * 86_400_000));

/** Số ngày từ `from` đến `to`; âm khi `to` đã qua. */
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);

/** Cùng ngày của tháng khác, hoặc ngày cuối của tháng đó: 31/01 thêm một tháng là 28/02. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + months, 0));
  return `${iso(last).slice(0, 8)}${pad(Math.min(day, last.getUTCDate()))}`;
}

/** 0 = Chủ nhật … 6 = Thứ bảy, như trong hồ sơ. */
export const weekdayOf = (date: string) => utc(date).getUTCDay();
export const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const WEEKDAY_NAMES = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

const clocks = new Map<string, Intl.DateTimeFormat>(); // making one takes far longer than using it
/** Ngày và giờ địa phương của một thời điểm, theo múi giờ trong HỒ SƠ. */
export function localParts(instant: string | number, timezone: string): { date: string; time: string } {
  let clock = clocks.get(timezone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en", {
      timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    });
    if (clocks.size < 50) clocks.set(timezone, clock); // the server sees the zones of all its users
  }
  const parts = clock.formatToParts(new Date(instant));
  const of = (type: string) => parts.find((part) => part.type === type)!.value;
  return { date: `${of("year")}-${of("month")}-${of("day")}`, time: `${of("hour")}:${of("minute")}` };
}

export const showDate = (date: string) => date.split("-").reverse().join("/");

/** "Hôm nay", "Ngày mai", "T6, 25/12"; có năm khi khác năm nay. */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "Hôm nay";
  if (date === addDays(today, 1)) return "Ngày mai";
  if (date === addDays(today, -1)) return "Hôm qua";
  const shown = showDate(date);
  return `${WEEKDAYS[weekdayOf(date)]}, ${date.slice(0, 4) === today.slice(0, 4) ? shown.slice(0, 5) : shown}`;
}

/** Ngày gõ tay, ngày trước tháng sau. Bàn phím số của điện thoại không có dấu gạch, nên 28122026 cũng được. */
export function parseDate(text: string): string | null {
  const match = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})$/.exec(text.trim()) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number) as [number, number, number];
  const date = `${year}-${pad(month)}-${pad(day)}`;
  const real = new Date(Date.UTC(year, month - 1, day));
  return real.getUTCMonth() === month - 1 && real.getUTCDate() === day && date >= MIN_DATE && date <= MAX_DATE ? date : null;
}

/** Giờ gõ tay: 14:30, 14h30, 1430, hay chỉ 14. */
export function parseTime(text: string): string | null {
  const match = /^(\d{1,2})(?:[:h.](\d{2})?)?$/i.exec(text.trim()) ?? /^(\d{1,2})(\d{2})$/.exec(text.trim());
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2] ?? 0);
  return hour < 24 && minute < 60 ? `${pad(hour)}:${pad(minute)}` : null;
}

/** Sáu tuần có tháng của `date`, để bảng tháng luôn cao bằng nhau. */
export function monthWeeks(date: string, weekStart: number): string[][] {
  const first = `${date.slice(0, 8)}01`;
  const start = addDays(first, -((weekdayOf(first) - weekStart + 7) % 7));
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, day) => addDays(start, week * 7 + day)));
}

/** "1 giờ 30 phút", "2 giờ", "45 phút" */
export function minutesText(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return [hours && `${hours} giờ`, (rest || !hours) && `${rest} phút`].filter(Boolean).join(" ");
}
