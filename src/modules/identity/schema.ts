import { z } from "zod";

/** Cùng mẫu với CHECK của `app.profiles.timezone`: chỉ tên IANA, thứ mà cả Postgres lẫn trình duyệt đều hiểu. */
const IANA = /^(UTC|Etc\/GMT(\+([0-9]|1[0-2])|-([0-9]|1[0-4]))|[A-Z][A-Za-z_]+(\/[A-Za-z_-]+)+)$/;
function isTimeZone(name: string): boolean {
  if (!IANA.test(name)) return false;
  try {
    new Intl.DateTimeFormat("vi", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** Trường không gửi thì giữ nguyên. `weekStart`: 0 là Chủ nhật, 1 là thứ Hai. */
export const profilePatch = z
  .strictObject({
    displayName: z
      .string("Nhập tên của bạn.")
      .normalize()
      .trim()
      .min(1, "Nhập tên của bạn.")
      .max(80, "Tên dài tối đa 80 ký tự.")
      .optional(),
    timezone: z.string("Chọn múi giờ.").refine(isTimeZone, "Chọn múi giờ trong danh sách.").optional(),
    weekStart: z.int("Chọn ngày đầu tuần.").min(0, "Chọn ngày đầu tuần.").max(6, "Chọn ngày đầu tuần.").optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Không có thay đổi nào để lưu.");

export type ProfilePatch = z.output<typeof profilePatch>;
