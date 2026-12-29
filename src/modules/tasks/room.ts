import { addDays } from "@/shared/time/local";
import { capOf, type DayCaps } from "@/modules/scheduling/advice";

// Chia các buổi học lặp lại vào từng ngày theo giới hạn. Luật do Product Owner đặt: ngày đã đủ giờ thì buổi mới, dù chỉ một
// phút, sang ngày khác; một buổi không bao giờ bị cắt đôi. Vì lần sau chỉ được đặt khi lần này xong, nên khi có nhiều môn hơn sức
// chứa thì các môn tự xoay vòng.

/** Tìm trong ngần này ngày. */
export const MAX_SHIFT = 60;

/** Ngày đầu tiên từ `from` còn đủ chỗ cho cả buổi, không quá `until`, không phải ngày đã chặn. null: không có ngày nào. */
export function roomyDate({ from, until, minutes }: { from: string; until?: string; minutes: number }, used: ReadonlyMap<string, number>, caps: DayCaps,
  blocked: ReadonlySet<string> = new Set()): string | null {
  for (let i = 0, date = from; i <= MAX_SHIFT && !(until && date > until); i++, date = addDays(date, 1)) {
    if (!blocked.has(date) && (used.get(date) ?? 0) + minutes <= capOf(caps, date)) return date;
  }
  return null;
}
