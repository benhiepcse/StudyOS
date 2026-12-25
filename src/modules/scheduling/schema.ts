import { z } from "zod";
import { hasChange, MAX_RANGE_DAYS, NO_CHANGE, rangeOf } from "@/modules/calendar/schema";
import { MAX_MINUTES } from "@/modules/tasks/schema";
import { localDate, localTime } from "@/shared/time/zone";
import { type Limits, MAX_WINDOW_DAYS } from "./types";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

const minutes = (label: string, min: number, max: number) => {
  const message = `${label} phải là số phút nguyên từ ${min} đến ${max}.`;
  return z.int(message).min(min, message).max(max, message);
};

// Giờ rảnh và giới hạn ---------------------------------------------------------------

export const DEFAULT_LIMITS: Limits = { dailyCapMin: 240, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 };
/** Số khoảng trong một tuần gửi lên được. */
export const MAX_RULES = 100;

const limits = z
  .strictObject({
    dailyCapMin: minutes("Tối đa mỗi ngày", 15, 1440),
    minSessionMin: minutes("Phiên ngắn nhất", 5, 240),
    maxSessionMin: minutes("Phiên dài nhất", 5, 480),
    breakMin: minutes("Nghỉ giữa hai phiên", 0, 120),
  }, "Nhập đủ bốn giới hạn.")
  .refine((value) => value.maxSessionMin >= value.minSessionMin, { path: ["maxSessionMin"], error: "Phiên dài nhất không được ngắn hơn phiên ngắn nhất." })
  .refine((value) => value.dailyCapMin >= value.minSessionMin, { path: ["dailyCapMin"], error: "Tối đa mỗi ngày không được ít hơn phiên ngắn nhất." });

/** Chưa đặt, hoặc hỏng, thì là mặc định. */
export const readLimits = (settings: Record<string, unknown>): Limits => limits.safeParse(settings.schedule).data ?? DEFAULT_LIMITS;

const endTime = z.union([localTime, z.literal("24:00")], "Giờ phải có dạng 14:30.");
/** `localEnd` nhỏ hơn hoặc bằng `localStart` là qua nửa đêm; server lưu thành hai khoảng. "00:00" và "24:00" đều là hết ngày. */
const rule = z
  .strictObject({
    weekday: z.int("Chọn thứ trong tuần.").min(0, "Chọn thứ trong tuần.").max(6, "Chọn thứ trong tuần."),
    localStart: localTime,
    localEnd: endTime,
    kind: z.enum(["available", "break"], "Chọn rảnh hoặc nghỉ."),
  })
  .refine(({ localStart, localEnd }) => localStart !== localEnd, { path: ["localEnd"], error: "Giờ kết thúc phải khác giờ bắt đầu." });

/** `rules` thay cả danh sách; danh sách rỗng là quay về giờ mặc định của app. Phần không gửi thì giữ nguyên. */
export const availabilityPatch = z
  .strictObject({
    rules: z
      .array(rule).max(MAX_RULES, `Mỗi tuần tối đa ${MAX_RULES} khoảng.`)
      .refine((rules) => !rules.length || rules.some(({ kind }) => kind === "available"), "Thêm ít nhất một khoảng rảnh.")
      .optional(),
    limits: limits.optional(),
  })
  .refine(hasChange, NO_CHANGE);

/** Không gửi giờ là cả ngày. `end` nhỏ hơn hoặc bằng `start` là qua nửa đêm. */
export const newExceptionInput = z
  .strictObject({
    kind: z.enum(["available", "busy", "break"], "Chọn rảnh thêm, bận hoặc nghỉ."),
    date: localDate,
    start: localTime.optional(),
    end: localTime.optional(),
  })
  .refine(({ start, end }) => (start === undefined) === (end === undefined), { path: ["end"], error: "Nhập cả giờ bắt đầu và kết thúc, hoặc bỏ trống cả hai." })
  .refine(({ start, end }) => start === undefined || start !== end, { path: ["end"], error: "Giờ kết thúc phải khác giờ bắt đầu." });

/** null: bỏ số đã nhập. */
export const effortInput = z.strictObject({ remainingMin: minutes("Thời gian còn lại", 0, MAX_MINUTES).nullable() });

// Đề xuất ------------------------------------------------------------------------

const range = rangeOf(Math.min(MAX_WINDOW_DAYS, MAX_RANGE_DAYS), { trigger: z.literal("optimize_range") });
export const newPlanInput = z.discriminatedUnion("trigger", [
  z.strictObject({ trigger: z.literal("optimize_today") }),
  range,
  z.strictObject({ trigger: z.literal("balance_overdue") }),
  z.strictObject({ trigger: z.literal("balance_hub_workload"), hubId: z.guid("Chọn nhóm.") }),
  z
    .strictObject({
      trigger: z.literal("prioritize_task"),
      taskId: z.guid("Chọn task.").optional(),
      hubTaskId: z.guid("Chọn task.").optional(),
      target: z.enum(["today", "tomorrow", "asap"], "Chọn hôm nay, ngày mai hoặc sớm nhất."),
    })
    .refine(({ taskId, hubTaskId }) => (taskId === undefined) !== (hubTaskId === undefined), { path: ["taskId"], error: "Chọn task." }),
], "Chọn một cách xếp lịch.");

/** Có phương án thì phải chọn `option`. Không gửi `groupIds` là áp dụng mọi nhóm. */
export const applyInput = z.strictObject({
  option: z.enum(["defer_lower_priority", "split", "extend_availability"], "Chọn một phương án áp dụng được.").optional(),
  groupIds: z.array(z.string().max(20)).min(1, "Chọn ít nhất một thay đổi.").max(5000).optional(),
});

export type AvailabilityPatch = z.output<typeof availabilityPatch>;
export type NewExceptionInput = z.output<typeof newExceptionInput>;
export type NewPlanInput = z.output<typeof newPlanInput>;
export type ApplyInput = z.output<typeof applyInput>;
