import { z } from "zod";
import type { Tx } from "@/shared/db/client";

// Nơi duy nhất đổi ngày giờ người dùng chọn thành thời điểm. Trình duyệt gửi đúng ngày và giờ đã chọn, server đổi
// theo múi giờ trong HỒ SƠ, nên điện thoại đặt múi giờ khác vẫn đúng.
// Dùng Temporal có sẵn của Node 26 (xem "engines" trong package.json).

export const localDate = z.iso
  .date("Chọn một ngày hợp lệ.")
  .refine((date) => date >= "2000-01-01" && date <= "2099-12-31", "Năm phải từ 2000 đến 2099.");

export const localTime = z
  .string("Giờ phải có dạng 14:30.")
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ phải có dạng 14:30.");

export async function profileZone(tx: Tx): Promise<string> {
  const [profile] = await tx`select timezone from app.profiles where id = app.actor_id()`;
  return profile.timezone;
}

/**
 * Khi đổi giờ mùa: giờ bị bỏ qua được đẩy tới (02:30 thành 03:30), giờ lặp lại lấy lần sau.
 * Riêng 00:00 luôn là lúc bắt đầu ngày, để phiên bắt đầu hay kết thúc lúc nửa đêm khớp với ranh giới của `dayRange`.
 */
export function instantAt({ date, time }: { date: string; time: string }, tz: string): Date {
  const local = Temporal.PlainDateTime.from(`${date}T${time}`);
  const zoned =
    time === "00:00" ? local.toPlainDate().toZonedDateTime(tz) : local.toZonedDateTime(tz, { disambiguation: "later" });
  return new Date(zoned.epochMilliseconds);
}
