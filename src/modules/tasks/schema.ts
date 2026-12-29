import { z } from "zod";
import { localDate, localTime } from "@/shared/time/zone";
import { TASK_PRIORITIES, TASK_STATUSES } from "./domain";
import { sortDays } from "./repeat";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

/** Số phút lớn nhất của ước lượng và thời gian còn lại (1000 giờ). Trùng CHECK trong 0003_tasks.sql. */
export const MAX_MINUTES = 60_000;
export const MAX_CHECKLIST_ITEMS = 100;
export const MAX_PAGE_SIZE = 100;

/** `normalize`: chữ dán từ macOS có thể dùng dấu rời, nhìn giống hệt nhưng so sánh không khớp. */
export const title = (label: string) =>
  z
    .string(`Nhập tên ${label}.`)
    .normalize()
    .trim()
    .min(1, `Nhập tên ${label}.`)
    .max(200, `Tên ${label} dài tối đa 200 ký tự.`);

/** Rỗng hoặc null nghĩa là không có mô tả. */
export const description = z
  .string("Mô tả phải là chữ.")
  .normalize()
  .trim()
  .max(5000, "Mô tả dài tối đa 5000 ký tự.")
  .transform((text) => text || null)
  .nullable();

export const minutes = (label: string, min: number) => {
  const message = `${label} phải là số phút nguyên từ ${min} đến ${MAX_MINUTES}.`;
  return z.int(message).min(min, message).max(MAX_MINUTES, message);
};

/**
 * Hạn theo giờ trong hồ sơ: ngày, và giờ nếu người dùng chọn. Server đổi sang thời điểm và lấy 23:59 khi thiếu giờ,
 * nên trình duyệt không tự tính `dueAt`.
 */
export const due = z.strictObject(
  {
    date: localDate,
    time: localTime.optional(),
  },
  "Chọn một ngày hợp lệ.",
);
export type DueInput = z.output<typeof due>;

const weekday = z.int("Chọn thứ trong tuần.").min(0, "Chọn thứ trong tuần.").max(6, "Chọn thứ trong tuần.");
/** Ngày cuối cùng còn lặp lại. */
const until = localDate.optional();
export const repeatRule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("daily"), until }),
  z.strictObject({ kind: z.literal("weekly"), days: z.array(weekday, "Chọn thứ trong tuần.").min(1, "Chọn ít nhất một thứ.").max(7).transform(sortDays), until }),
], "Chọn cách lặp lại.");

const fields = {
  title: title("task"),
  description: description.optional(),
  subjectId: z.guid("Chọn môn học.").nullable().optional(),
  priority: z.enum(TASK_PRIORITIES, "Chọn mức ưu tiên.").optional(),
  due: due.nullable().optional(),
  estimatedMin: minutes("Ước lượng", 1).nullable().optional(),
  splitAllowed: z.boolean("Giá trị chia nhỏ phải là đúng hoặc sai.").optional(),
  /** Chưa có hạn thì hạn là ngày gần nhất đúng lịch lặp lại. */
  repeat: repeatRule.nullable().optional(),
};

/** Lệnh sửa rỗng sẽ tăng phiên bản mà không đổi gì, làm thiết bị khác bị báo xung đột vô cớ. */
export const hasChange = (input: object) => Object.values(input).some((value) => value !== undefined);
export const NO_CHANGE = "Không có thay đổi nào để lưu.";

/** Chỉ cần tên. */
export const newTaskInput = z.strictObject(fields);

/** Trường không gửi thì giữ nguyên; trạng thái chỉ đổi qua `/transition`. */
export const taskPatch = z
  .strictObject({
    ...fields,
    title: fields.title.optional(),
    remainingMin: minutes("Thời gian còn lại", 0).optional(),
    progressPct: z
      .int("Tiến độ phải là số nguyên từ 0 đến 100.")
      .min(0, "Tiến độ phải là số nguyên từ 0 đến 100.")
      .max(100, "Tiến độ phải là số nguyên từ 0 đến 100.")
      .optional(),
  })
  .refine(hasChange, NO_CHANGE);

export const transitionInput = z.strictObject({ to: z.enum(TASK_STATUSES, "Chọn một trạng thái.") });

export const newChecklistItem = z.strictObject({ title: title("mục") });
/** `checked` là giá trị muốn có, không phải lệnh đảo, nên gửi lại hay gửi chồng nhau đều ra cùng kết quả. */
export const checklistItemPatch = z
  .strictObject({ title: title("mục").optional(), checked: z.boolean("Giá trị đánh dấu phải là đúng hoặc sai.").optional() })
  .refine(hasChange, NO_CHANGE);

const flag = z
  .enum(["true", "false"], "Chỉ nhận true hoặc false.")
  .transform((value) => value === "true")
  .optional();
const PAGE_MESSAGE = `Số task mỗi trang phải từ 1 đến ${MAX_PAGE_SIZE}.`;

/** Các bộ lọc kết hợp bằng VÀ. `status` nhận nhiều giá trị cách nhau bằng dấu phẩy. */
export const taskQuery = z.strictObject({
  inbox: flag,
  overdue: flag,
  subjectId: z.guid("Chọn môn học.").optional(),
  status: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(z.enum(TASK_STATUSES, "Chọn một trạng thái.")))
    .optional(),
  q: z.string().trim().max(200, "Từ khóa dài tối đa 200 ký tự.").optional(),
  after: z.guid("Vị trí trang không hợp lệ.").optional(),
  limit: z.coerce.number(PAGE_MESSAGE).int(PAGE_MESSAGE).min(1, PAGE_MESSAGE).max(MAX_PAGE_SIZE, PAGE_MESSAGE).default(50),
});

export type NewTaskInput = z.output<typeof newTaskInput>;
export type TaskPatch = z.output<typeof taskPatch>;
export type ChecklistItemPatch = z.output<typeof checklistItemPatch>;
export type TaskQuery = z.output<typeof taskQuery>;
