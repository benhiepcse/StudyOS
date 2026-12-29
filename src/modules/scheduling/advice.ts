import { weekdayOf } from "@/shared/time/local";
import type { Limits } from "./types";

// Nên tự học bao nhiêu mỗi ngày. Nguồn, cách tính và chỗ còn yếu của bằng chứng: docs/product/luong-hoc-moi-ngay.md.

export type DayCaps = Pick<Limits, "dailyCapMin" | "weekendCapMin">;

export const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;
/** Chưa đặt riêng cho cuối tuần thì như ngày thường. */
export const weekendCap = ({ dailyCapMin, weekendCapMin }: DayCaps) => weekendCapMin ?? dailyCapMin;
export const capOn = (caps: DayCaps, weekday: number) => (isWeekend(weekday) ? weekendCap(caps) : caps.dailyCapMin);
export const capOf = (caps: DayCaps, date: string) => capOn(caps, weekdayOf(date));
export const weekOf = (caps: DayCaps) => 5 * caps.dailyCapMin + 2 * weekendCap(caps);

/** 4 giờ ngày thường, 5 giờ cuối tuần: 30 giờ mỗi tuần, bằng 2 giờ tự học cho mỗi giờ lên lớp của 15 tín chỉ. */
export const ADVISED = { dailyCapMin: 240, weekendCapMin: 300 } satisfies DayCaps;
/** Giờ lên lớp của một tuần học đủ 15 tín chỉ. */
const CLASS_WEEK = 15 * 60;
/** Quá số giờ này mỗi tuần, tính cả lên lớp, thì kết quả tăng chậm hơn số giờ bỏ ra. */
const SLOWER_WEEK = 48 * 60;
/** WHO và ILO: từ 55 giờ mỗi tuần thì nguy cơ đột quỵ và bệnh tim cao hơn. */
const RISKY_WEEK = 55 * 60;

export type Load = "fine" | "slower" | "risky";
export function loadOf(caps: DayCaps): Load {
  const week = weekOf(caps) + CLASS_WEEK;
  return week >= RISKY_WEEK ? "risky" : week > SLOWER_WEEK ? "slower" : "fine";
}

/**
 * Chia số phút cần học mỗi tuần cho các ngày, theo tỷ lệ 4 : 5 của `ADVISED`, không ngày nào quá giới hạn; bên nào chạm trần thì bên
 * kia nhận phần còn lại. `missingMin`: phần mà cả tuần không chứa nổi. Làm tròn lên 5 phút.
 */
export function shareWeek(needMin: number, caps: DayCaps): { weekdayMin: number; weekendMin: number; missingMin: number } {
  const wide = weekendCap(caps), narrow = caps.dailyCapMin, up = (value: number, cap: number) => Math.min(cap, Math.ceil(value / 5 - 1e-9) * 5);
  const { dailyCapMin: a, weekendCapMin: b } = ADVISED, part = needMin / (5 * a + 2 * b);
  let weekday = part * a, weekend = part * b;
  if (weekday > narrow) [weekday, weekend] = [narrow, (needMin - 5 * narrow) / 2];
  else if (weekend > wide) [weekday, weekend] = [(needMin - 2 * wide) / 5, wide];
  return { weekdayMin: up(weekday, narrow), weekendMin: up(weekend, wide), missingMin: Math.max(0, needMin - weekOf(caps)) };
}
