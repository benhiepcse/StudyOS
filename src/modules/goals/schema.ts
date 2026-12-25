import { z } from "zod";
import { localDate } from "@/shared/time/zone";
import { GOAL_PERIODS } from "./domain";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

/** Số môn, và số task chọn riêng, của một mục tiêu. */
export const MAX_GOAL_LINKS = 500;

const ids = (message: string) => z.array(z.guid(message), message).max(MAX_GOAL_LINKS, `Chọn tối đa ${MAX_GOAL_LINKS} mục.`);

const fields = {
  title: z.string("Nhập tên mục tiêu.").normalize().trim().min(1, "Nhập tên mục tiêu.").max(200, "Tên mục tiêu dài tối đa 200 ký tự."),
  period: z.enum(GOAL_PERIODS, "Chọn tuần, tháng hoặc năm."),
  dueOn: localDate,
  subjectIds: ids("Chọn môn học."),
  taskIds: ids("Chọn task."),
};

/** Mục tiêu chưa có môn hay task nào vẫn lưu được; nó không tự hoàn thành. */
export const newGoalInput = z.strictObject({ ...fields, subjectIds: fields.subjectIds.default([]), taskIds: fields.taskIds.default([]) });

/** Trường không gửi thì giữ nguyên. `subjectIds` và `taskIds` thay cả danh sách. */
export const goalPatch = z
  .strictObject(fields)
  .partial()
  // Lệnh sửa rỗng sẽ tăng phiên bản mà không đổi gì, làm thiết bị khác bị báo xung đột vô cớ.
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Không có thay đổi nào để lưu.");

export type NewGoalInput = z.output<typeof newGoalInput>;
export type GoalPatch = z.output<typeof goalPatch>;
