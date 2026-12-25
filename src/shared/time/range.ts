// Hàm thuần, chỉ dùng đối tượng Temporal được truyền vào. Chạy được ở trình duyệt đã nạp polyfill.

/** Từ `from` đến ngay trước `to`. */
export type TimeRange = { from: Temporal.Instant; to: Temporal.Instant };

const startOf = (date: Temporal.PlainDate, tz: string) => date.toZonedDateTime(tz).toInstant();

/** Một ngày địa phương. Ngày đổi giờ mùa dài 23 hoặc 25 giờ, nên không được cộng 24 giờ. */
export function dayRange(date: Temporal.PlainDate, tz: string): TimeRange {
  return { from: startOf(date, tz), to: startOf(date.add({ days: 1 }), tz) };
}

/** Tuần chứa `date`. `weekStart`: 0 = Chủ nhật … 6 = Thứ bảy, như trong hồ sơ. */
export function weekRange(date: Temporal.PlainDate, tz: string, weekStart: number): TimeRange {
  const first = date.subtract({ days: (date.dayOfWeek - weekStart + 7) % 7 });
  return { from: startOf(first, tz), to: startOf(first.add({ days: 7 }), tz) };
}

/** Số phút của phiên nằm trong khoảng. Phiên qua nửa đêm được chia cho hai ngày, không đếm hai lần. */
export function minutesWithin(block: { startAt: string; endAt: string }, range: TimeRange): number {
  const from = Math.max(Date.parse(block.startAt), range.from.epochMilliseconds);
  const to = Math.min(Date.parse(block.endAt), range.to.epochMilliseconds);
  return Math.max(0, to - from) / 60_000;
}
