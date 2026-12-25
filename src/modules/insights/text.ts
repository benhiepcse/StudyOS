import { showMinutes } from "@/modules/calendar/plan";
import { addDays, showDate, WEEKDAY_NAMES, weekdayOf } from "@/shared/time/local";
import type { InsightsDTO } from "./service";

// Câu chữ và các vạch của trang Thống kê. Hàm thuần.

/** "Nhiều hơn tuần trước 1 giờ 20". Kỳ đang diễn ra nói rõ là so với cùng số ngày. */
export function comparison({ period, running, studiedMin, previous }: Pick<InsightsDTO, "period" | "running" | "studiedMin" | "previous">): string {
  const before = period === "day" ? "hôm trước" : "tuần trước", change = studiedMin - previous.studiedMin;
  const same = period === "week" && running && previous.days < 7 ? ` (so ${previous.days} ngày đầu tuần)` : "";
  if (!studiedMin && !previous.studiedMin) return `${period === "day" ? "Hôm trước" : "Tuần trước"} cũng chưa ghi giờ nào${same}`;
  return (change ? `${change > 0 ? "Nhiều" : "Ít"} hơn ${before} ${showMinutes(Math.abs(change))}` : `Bằng ${before}`) + same;
}

/** Tên của kỳ: "Tuần này", "Tuần trước", "Hôm nay", "Hôm qua", hoặc ngày. */
export function periodName({ period, from, to, today, running }: Pick<InsightsDTO, "period" | "from" | "to" | "today" | "running">): string {
  if (period === "day") return running ? "Hôm nay" : from === addDays(today, -1) ? "Hôm qua" : `${WEEKDAY_NAMES[weekdayOf(from)]}, ${showDate(from)}`;
  if (running) return "Tuần này";
  if (to >= addDays(today, -7)) return "Tuần trước";
  return `${from.slice(0, 4) === to.slice(0, 4) ? showDate(from).slice(0, 5) : showDate(from)} – ${showDate(to)}`;
}

/** Các vạch của trục giờ, tính bằng phút: từ 0 tới số tròn đầu tiên không nhỏ hơn cột cao nhất, nhiều nhất năm khoảng. */
export function hourMarks(most: number): number[] {
  const step = [15, 30, 60, 120, 180, 240, 360].find((step) => most <= step * 4) ?? 360;
  return Array.from({ length: Math.max(1, Math.ceil(most / step)) + 1 }, (_, i) => i * step);
}
/** 0 · 30 phút · 2 giờ, ngắn cho trục: "0", "30p", "2g", "1g30". */
export function markText(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return !minutes ? "0" : `${hours ? `${hours}g` : ""}${rest ? `${rest}${hours ? "" : "p"}` : ""}`;
}
