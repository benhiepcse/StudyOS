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

/** Các mốc nhắc chọn được, là số phút trước hạn: từ 5 phút đến 7 ngày. app.due_reminders chỉ nhìn trước 7 ngày. */
export const REMINDER_MARKS = [5, 10, 15, 30, 60, 120, 360, 720, 1440, 2880, 4320, 10080] as const;
export const REMINDER_TYPES = ["task", "exam", "meeting", "session"] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];
export type Reminder = { on: boolean; before: number[] };
export type Reminders = Record<ReminderType, Reminder>;

/** Trùng mặc định trong app.reminder_marks (0015_focus.sql). */
export const DEFAULT_REMINDERS: Reminders = {
  task: { on: true, before: [1440, 120] },
  exam: { on: true, before: [10080, 1440, 120] },
  meeting: { on: true, before: [1440, 15] },
  session: { on: false, before: [10] },
};

const reminder = z.strictObject({
  on: z.boolean("Chọn bật hoặc tắt."),
  before: z
    .array(z.literal([...REMINDER_MARKS], "Chọn mốc nhắc trong danh sách."), "Chọn ít nhất một mốc nhắc.")
    .min(1, "Chọn ít nhất một mốc nhắc.")
    .transform((marks) => [...new Set(marks)].sort((a, b) => b - a)),
});
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = z.string("Giờ phải có dạng 22:00.").regex(TIME, "Giờ phải có dạng 22:00.");
const quietHours = z
  .strictObject({ from: time, to: time }, "Chọn giờ bắt đầu và kết thúc.")
  .refine(({ from, to }) => from !== to, { path: ["to"], error: "Giờ kết thúc phải khác giờ bắt đầu." });
/** Giờ địa phương theo hồ sơ; `to` nhỏ hơn `from` là qua nửa đêm. */
export type QuietHours = z.output<typeof quietHours>;

const between = (label: string, min: number, max: number) => {
  const message = `${label} phải là số nguyên từ ${min} đến ${max}.`;
  return z.int(message).min(min, message).max(max, message);
};
const pomodoro = z.strictObject({
  focusMin: between("Số phút học", 1, 120),
  breakMin: between("Số phút nghỉ", 1, 60),
  longBreakMin: between("Số phút nghỉ dài", 1, 60),
  rounds: between("Số vòng", 2, 12),
});
export type Pomodoro = z.output<typeof pomodoro>;
export const DEFAULT_POMODORO: Pomodoro = { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 4 };

/** Đọc hai cột jsonb của hồ sơ. Phần chưa đặt hoặc hỏng thì là mặc định, nên màn hình luôn có đủ giá trị. */
export function readSettings(settings: Record<string, unknown>, quiet: unknown) {
  const saved = (settings.reminders ?? {}) as Partial<Record<ReminderType, unknown>>;
  const of = (type: ReminderType) => reminder.safeParse(saved[type]).data ?? DEFAULT_REMINDERS[type];
  return {
    reminders: { task: of("task"), exam: of("exam"), meeting: of("meeting"), session: of("session") } satisfies Reminders,
    quietHours: quietHours.safeParse(quiet).data ?? null,
    pomodoro: pomodoro.safeParse(settings.pomodoro).data ?? DEFAULT_POMODORO,
  };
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
    /** Loại không gửi thì giữ nguyên. */
    reminders: z.strictObject({ task: reminder, exam: reminder, meeting: reminder, session: reminder }).partial().optional(),
    /** null: tắt giờ yên lặng. */
    quietHours: quietHours.nullable().optional(),
    pomodoro: pomodoro.optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Không có thay đổi nào để lưu.");

export type ProfilePatch = z.output<typeof profilePatch>;
