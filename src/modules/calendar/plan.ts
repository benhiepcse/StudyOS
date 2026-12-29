// Xếp phiên vào từng ngày cho màn hình Hôm nay và Tuần. Hàm thuần, chạy ở trình duyệt.
import { Temporal } from "temporal-polyfill";
import { addDays, localParts, weekdayOf } from "@/shared/time/local";
import { dayRange, minutesWithin } from "@/shared/time/range";
import type { BlockDTO } from "./domain";

/** Phần của một phiên nằm trong một ngày. */
type Planned = Pick<BlockDTO, "startAt" | "endAt" | "displaced">;
export interface Piece<B extends Planned = BlockDTO> {
  block: B;
  minutes: number;
  /** Phiên bắt đầu từ ngày hôm trước, hoặc còn kéo sang ngày hôm sau. */
  before: boolean;
  after: boolean;
}
export interface PlanDay<B extends Planned = BlockDTO> { date: string; pieces: Piece<B>[]; /** Không tính phiên chưa có chỗ. */ minutes: number }

/** Trộn hai bản Temporal là lỗi, nên chỉ polyfill đi vào `dayRange`; kiểu của hai bản giống nhau. */
const rangeOf = (date: string, timezone: string) => dayRange(Temporal.PlainDate.from(date) as never, timezone);

/** Phiên qua nửa đêm có mặt ở cả hai ngày, và mỗi ngày chỉ đếm phần của mình. */
export function planDays<B extends Planned>(blocks: B[], dates: string[], timezone: string): PlanDay<B>[] {
  return dates.map((date) => {
    const range = rangeOf(date, timezone);
    const pieces = blocks.map((block) => ({
      block, minutes: minutesWithin(block, range),
      before: Date.parse(block.startAt) < range.from.epochMilliseconds, after: Date.parse(block.endAt) > range.to.epochMilliseconds,
    })).filter(({ minutes }) => minutes > 0).sort((a, b) => Date.parse(a.block.startAt) - Date.parse(b.block.startAt));
    return { date, pieces, minutes: totalOf(pieces) };
  });
}

const totalOf = (pieces: Piece<Planned>[]) => pieces.reduce((sum, { block, minutes }) => sum + (block.displaced ? 0 : minutes), 0);

/** Bảy ngày của tuần chứa `date`. */
export function weekDates(date: string, weekStart: number): string[] {
  const first = addDays(date, -((weekdayOf(date) - weekStart + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/** Ngày và giờ mới khi phiên được kéo đi `days` ngày: giờ trên đồng hồ giữ nguyên. */
export function shifted({ startAt, endAt }: BlockDTO, days: number, timezone: string) {
  const local = (instant: string) => {
    const { date, time } = localParts(instant, timezone);
    return { date: addDays(date, days), time };
  };
  const instant = (from: string) => Temporal.Instant.from(from).toZonedDateTimeISO(timezone).add({ days }).toInstant().toString();
  return { send: { start: local(startAt), end: local(endAt) }, shown: { startAt: instant(startAt), endAt: instant(endAt) } };
}

/** 45 phút · 1 giờ · 1 giờ 30 */
export function showMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = Math.round(minutes % 60);
  return !hours ? `${rest} phút` : rest ? `${hours} giờ ${rest}` : `${hours} giờ`;
}
