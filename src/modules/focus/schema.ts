import { z } from "zod";
import { hasChange, NO_CHANGE } from "@/modules/calendar/schema";
import { localDate, localTime } from "@/shared/time/zone";
import { FOCUS_ACTIONS, FOCUS_MODES } from "./domain";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

export const MAX_TARGET_MIN = 240;
/** Độ dài lớn nhất của một lần "Ghi giờ đã học". */
export const MAX_MANUAL_MIN = 720;

const minutes = (max: number) => {
  const message = `Số phút phải là số nguyên từ 1 đến ${max}.`;
  return z.int(message).min(1, message).max(max, message);
};

const link = {
  taskId: z.guid("Chọn task.").nullable().optional(),
  hubTaskId: z.guid("Chọn task.").nullable().optional(),
  subjectId: z.guid("Chọn môn học.").nullable().optional(),
};
export type FocusLink = { taskId?: string | null; hubTaskId?: string | null; subjectId?: string | null };
const oneLink = ({ taskId, hubTaskId, subjectId }: FocusLink) => [taskId, hubTaskId, subjectId].filter(Boolean).length <= 1;
const ONE_LINK = { path: ["taskId"], error: "Chỉ gắn với một task hoặc một môn." };

/** `targetMin` chỉ dành cho đếm ngược. Pomodoro lấy số phút trong Cài đặt. */
export const newFocusInput = z
  .strictObject({ mode: z.enum(FOCUS_MODES, "Chọn kiểu đồng hồ."), targetMin: minutes(MAX_TARGET_MIN).optional(), ...link })
  .refine(({ mode, targetMin }) => (mode === "countdown") === (targetMin !== undefined), {
    path: ["targetMin"], error: "Chọn số phút cho đếm ngược; kiểu khác thì không có số phút.",
  })
  .refine(oneLink, ONE_LINK);

export const focusActionInput = z.strictObject({ action: z.enum(FOCUS_ACTIONS, "Chọn một lệnh.") });

/** Ngày và giờ bắt đầu theo múi giờ hồ sơ. */
export const manualFocusInput = z
  .strictObject({ date: localDate, time: localTime, minutes: minutes(MAX_MANUAL_MIN), ...link })
  .refine(oneLink, ONE_LINK);

/** Gửi một trong ba mã thì nó thay liên kết cũ; gửi null là bỏ liên kết. `minutes` chỉ bớt được, không thêm được. */
export const focusPatch = z
  .strictObject({ minutes: z.int("Nhập số phút.").min(1, "Còn ít nhất 1 phút. Muốn bỏ cả phiên thì hãy xóa.").optional(), ...link })
  .refine(hasChange, NO_CHANGE)
  .refine(oneLink, ONE_LINK);

export type NewFocusInput = z.output<typeof newFocusInput>;
export type ManualFocusInput = z.output<typeof manualFocusInput>;
export type FocusPatch = z.output<typeof focusPatch>;
