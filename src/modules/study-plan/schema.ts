import { z } from "zod";
import { MAX_MINUTES } from "@/modules/tasks/schema";
import { localDate, localTime } from "@/shared/time/zone";
import { daysBetween } from "@/shared/time/local";
import { MAX_PLAN_DAYS } from "./engine/types";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

const whole = (label: string, min: number, max: number, unit = "phút") => {
  const message = `${label} phải từ ${min} đến ${max} ${unit}.`;
  return z.int(message).min(min, message).max(max, message);
};
/** Lưới của kế hoạch là 5 phút, nên số phút nào cũng chia hết cho 5. */
const fives = (label: string, min: number, max: number) => whole(label, min, max).multipleOf(5, `${label} phải chia hết cho 5.`);

export const MAX_LESSONS = 300;

export const studySettings = z
  .strictObject({
    dailyMin: z.array(fives("Giờ học mỗi ngày", 0, 720)).length(7).refine((days) => days.some((one) => one > 0), "Chọn ít nhất một ngày học trong tuần."),
    frames: z.array(z.strictObject({ from: localTime, to: z.union([localTime, z.literal("24:00")]) }).refine(({ from, to }) => to > from, "Khung giờ phải kết thúc sau khi bắt đầu.")).max(5),
    sessionMin: fives("Độ dài phiên", 15, 240),
    breakMin: fives("Giờ nghỉ", 0, 120),
    bufferPct: whole("Giờ dự phòng", 0, 50, "%"),
    paceDays: whole("Nhịp chương", 1, 90, "ngày").nullable(),
    paceGoalMin: fives("Số phút mỗi chương", 5, MAX_MINUTES).nullable(),
    early: z.boolean(),
    finishFirst: z.boolean(),
    splitDays: z.boolean(),
    shareDays: z.boolean(),
    practicePct: whole("Phần luyện tập", 0, 70, "%"),
    reviewPct: whole("Phần ôn", 0, 50, "%"),
    reviewDays: z.array(whole("Mốc ôn", 1, 60, "ngày")).max(6).transform((days) => [...new Set(days)].sort((a, b) => a - b)),
    finalReview: z.boolean(),
    groupReview: z.strictObject({ every: whole("Số chương", 1, 10, "chương"), minutes: fives("Thời lượng buổi ôn", 10, 600) }).nullable(),
    /** Việc cần làm trong phiên luyện tập, hiện ra khi tới phiên. */
    practiceNote: z.string().trim().max(300, "Ghi chú tối đa 300 ký tự.").nullable(),
  })
  .refine(({ practicePct, reviewPct }) => practicePct + reviewPct <= 90, { path: ["practicePct"], error: "Luyện tập và ôn cộng lại tối đa 90%." });
export type StudyPlanSettings = z.output<typeof studySettings>;

const title = z.string().trim().min(1, "Nhập tên kế hoạch.").max(200, "Tên tối đa 200 ký tự.");
const id = (message: string) => z.guid(message);

const fields = {
  subjectId: id("Chọn môn."),
  examId: id("Chọn kỳ thi.").nullable(),
  title,
  startDate: localDate,
  endDate: localDate,
  lessonIds: z.array(id("Chọn bài.")).min(1, "Chọn ít nhất một bài.").max(MAX_LESSONS, `Mỗi kế hoạch tối đa ${MAX_LESSONS} bài.`),
  /** Số phút học và luyện của từng bài. Bài không có ở đây dùng thời lượng đã nhập ở trang môn; null là để app tự chia. */
  minutes: z.array(z.strictObject({ id: id("Chọn bài."), min: fives("Thời lượng", 5, 60_000).nullable() })).max(MAX_LESSONS),
  settings: studySettings,
};
const datesOk = <T extends { startDate: string; endDate: string }>(schema: z.ZodType<T>) => schema
  .refine(({ startDate, endDate }) => endDate >= startDate, { path: ["endDate"], error: "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu." })
  .refine(({ startDate, endDate }) => daysBetween(startDate, endDate) < MAX_PLAN_DAYS, { path: ["endDate"], error: "Mỗi kế hoạch dài tối đa một năm." });

export const previewInput = datesOk(z.strictObject(fields));
/** `now` và `hash` lấy từ bản xem trước, để lưu đúng những gì người dùng đã thấy. */
export const confirmInput = datesOk(z.strictObject({ ...fields, now: z.iso.datetime(), hash: z.string().length(64) }));

export const planPatch = z.strictObject({ title: title.optional(), endDate: localDate.optional(), settings: studySettings.optional() })
  .refine((patch) => Object.keys(patch).length > 0, "Không có gì để sửa.");
export const planQuery = z.strictObject({ subjectId: id("Chọn môn.").optional() });
export const newTemplate = z.strictObject({ name: z.string().trim().min(1, "Nhập tên mẫu.").max(80, "Tên mẫu tối đa 80 ký tự."), settings: studySettings });
export const itemPatch = z.strictObject({ mastered: z.boolean() });

const recall = {
  recallNote: z.string().trim().min(1).max(5000, "Tối đa 5000 ký tự.").nullable().optional(),
  recallRating: z.enum(["good", "partial", "forgot"], "Chọn Nhớ, Nhớ một phần hoặc Quên.").optional(),
};
export const outcomeInput = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("done"), ...recall }),
  z.strictObject({ outcome: z.literal("partial"), missingMin: fives("Số phút còn thiếu", 5, 1440), ...recall }),
  z.strictObject({ outcome: z.literal("missed") }),
], "Chọn một câu trả lời.");

export type PreviewInput = z.output<typeof previewInput>;
export type ConfirmInput = z.output<typeof confirmInput>;
export type PlanPatch = z.output<typeof planPatch>;
export type NewTemplate = z.output<typeof newTemplate>;
export type OutcomeInput = z.output<typeof outcomeInput>;
