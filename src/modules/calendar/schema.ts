import { z } from "zod";
import { localDate, localTime } from "@/shared/time/zone";
import { CALENDAR_KINDS, EVENT_KINDS, SERIES_KINDS } from "./domain";
import { ruleProblem } from "./series";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

/** Số ngày nhiều nhất của một lần đọc: đủ cho lịch tháng sáu hàng. */
export const MAX_RANGE_DAYS = 42;

/** Ngày và giờ trong hồ sơ, đúng như người dùng chọn. Server đổi sang thời điểm. */
export const moment = z.strictObject({ date: localDate, time: localTime }, "Chọn ngày và giờ.");

/** Lệnh sửa rỗng sẽ tăng phiên bản mà không đổi gì, làm thiết bị khác bị báo xung đột vô cớ. */
export const hasChange = (input: object) => Object.values(input).some((value) => value !== undefined);
export const NO_CHANGE = "Không có thay đổi nào để lưu.";

/** Đúng một trong hai: task cá nhân hoặc task nhóm đang được giao cho mình. */
export const newBlockInput = z
  .strictObject({
    taskId: z.guid("Chọn task.").optional(),
    hubTaskId: z.guid("Chọn task.").optional(),
    start: moment,
    end: moment,
  })
  .refine(({ taskId, hubTaskId }) => (taskId === undefined) !== (hubTaskId === undefined), {
    path: ["taskId"], error: "Chọn task.", when: () => true,
  });

/** Trường không gửi thì giữ nguyên. Phiên không chuyển sang task khác được. */
export const blockPatch = z
  .strictObject({
    start: moment.optional(),
    end: moment.optional(),
    locked: z.boolean("Giá trị khóa phải là đúng hoặc sai.").optional(),
  })
  .refine(hasChange, NO_CHANGE);

/** `from` và `to` là ngày đầu và ngày cuối, tính cả hai. */
export const rangeOf = <S extends z.ZodRawShape>(maxDays: number, filters: S) =>
  z
    .strictObject({ from: localDate, to: localDate, ...filters })
    .superRefine((input, ctx) => {
      const { from, to } = input as { from: string; to: string };
      const issue = (message: string) => ctx.addIssue({ code: "custom", path: ["to"], message });
      if (from > to) issue("Ngày cuối phải từ ngày đầu trở đi.");
      else if ((Date.parse(to) - Date.parse(from)) / 86_400_000 >= maxDays) issue(`Mỗi lần xem tối đa ${maxDays} ngày.`);
    });

/** Dùng cho `/time-blocks` và `/events`. */
export const rangeQuery = rangeOf(MAX_RANGE_DAYS, {});

/** Nhiều giá trị cách nhau bằng dấu phẩy. */
const listOf = <T extends z.ZodType<unknown, string>>(item: T) =>
  z.string().transform((value) => value.split(",")).pipe(z.array(item)).optional();

/** Số ngày nhiều nhất của `/calendar` và `/hubs/{id}/calendar`. */
export const MAX_CALENDAR_DAYS = 90;
export const calendarQuery = rangeOf(MAX_CALENDAR_DAYS, {
  subjectIds: listOf(z.guid("Chọn môn học.")),
  kinds: listOf(z.enum(CALENDAR_KINDS, "Chọn loại mục trên lịch.")),
});

// Sự kiện và lịch lặp --------------------------------------------------------------

/** Số buổi mỗi tuần nhập được trong một lần lưu. */
export const MAX_SESSIONS = 20;
/** Trùng CHECK trong 0005_events.sql. */
export const MAX_INTERVAL_WEEKS = 4;

const title = z
  .string("Nhập tên.")
  .normalize()
  .trim()
  .min(1, "Nhập tên.")
  .max(200, "Tên dài tối đa 200 ký tự.");

/** Rỗng hoặc null nghĩa là không có. */
export const optionalText = (label: string, max: number) =>
  z
    .string(`${label} phải là chữ.`)
    .normalize()
    .trim()
    .max(max, `${label} dài tối đa ${max} ký tự.`)
    .transform((text) => text || null)
    .nullable()
    .optional();

const subjectId = z.guid("Chọn môn học.").nullable().optional();
const location = optionalText("Địa điểm", 200);
const notes = optionalText("Ghi chú", 5000);

export const eventFields = {
  title,
  kind: z.enum(EVENT_KINDS, "Chọn loại sự kiện."),
  subjectId,
  start: moment,
  end: moment,
  locked: z.boolean("Giá trị khóa phải là đúng hoặc sai.").optional(),
  location,
  notes,
};

/** Không gửi `locked` thì lịch thi được khóa, loại khác thì không. Lịch thi không nhận `locked: false`. */
export const newEventInput = z.strictObject(eventFields);

/** Trường không gửi thì giữ nguyên. */
export const eventPatch = z
  .strictObject({
    ...eventFields,
    title: title.optional(),
    kind: eventFields.kind.optional(),
    start: moment.optional(),
    end: moment.optional(),
  })
  .refine(hasChange, NO_CHANGE);

const INTERVAL = `Số tuần giữa hai buổi phải từ 1 đến ${MAX_INTERVAL_WEEKS}.`;
const ruleFields = {
  weekday: z.int("Chọn thứ trong tuần.").min(0, "Chọn thứ trong tuần.").max(6, "Chọn thứ trong tuần."),
  localStart: localTime,
  localEnd: localTime,
  startDate: localDate,
  endDate: localDate,
  intervalWeeks: z.int(INTERVAL).min(1, INTERVAL).max(MAX_INTERVAL_WEEKS, INTERVAL),
};
const seriesKind = z.enum(SERIES_KINDS, "Chọn loại lịch.");

/** Một môn, nhiều buổi mỗi tuần. Mỗi buổi có ngày bắt đầu riêng, để lịch cách tuần chọn được tuần chẵn hay lẻ. */
export const newSeriesInput = z.strictObject({
  title,
  kind: seriesKind,
  subjectId,
  notes,
  sessions: z
    .array(
      z.strictObject({ ...ruleFields, location }).superRefine((session, ctx) => {
        const problem = ruleProblem({ ...session, timezone: "UTC" });
        if (problem) ctx.addIssue({ code: "custom", path: [problem.field], message: problem.message });
      }),
      "Thêm ít nhất một buổi.",
    )
    .min(1, "Thêm ít nhất một buổi.")
    .max(MAX_SESSIONS, `Mỗi lần lưu tối đa ${MAX_SESSIONS} buổi mỗi tuần.`),
});

const { startDate, ...followingRule } = ruleFields;
const followingFields = z.strictObject({ title, kind: seriesKind, subjectId, notes, location, ...followingRule }).partial();
const occurrenceDate = localDate;

/**
 * `one`: giờ mới của một buổi, là ngày và giờ địa phương theo múi giờ của QUY TẮC (`timezone`), không phải của hồ sơ.
 * `following`: các trường của quy tắc, trừ ngày bắt đầu, vì đó chính là buổi đang sửa.
 */
export const seriesEdit = z.discriminatedUnion(
  "scope",
  [
    z.strictObject({
      scope: z.literal("one"),
      occurrenceDate,
      patch: z
        .strictObject({ start: moment, end: moment, location }, "Nhập thay đổi.")
        .partial()
        .refine(hasChange, NO_CHANGE),
    }),
    z.strictObject({ scope: z.literal("following"), occurrenceDate, patch: followingFields.refine(hasChange, NO_CHANGE) }),
    z.strictObject({
      scope: z.literal("all"),
      patch: followingFields.extend({ startDate: startDate.optional() }).refine(hasChange, NO_CHANGE),
    }),
  ],
  "Chọn phạm vi: chỉ buổi này, từ buổi này trở đi, hoặc tất cả.",
);

export const seriesDelete = z.discriminatedUnion(
  "scope",
  [
    z.strictObject({ scope: z.literal("one"), occurrenceDate }),
    z.strictObject({ scope: z.literal("following"), occurrenceDate }),
    z.strictObject({ scope: z.literal("all") }),
  ],
  "Chọn phạm vi: chỉ buổi này, từ buổi này trở đi, hoặc tất cả.",
);

export type NewEventInput = z.output<typeof newEventInput>;
export type EventPatch = z.output<typeof eventPatch>;
export type NewSeriesInput = z.output<typeof newSeriesInput>;
export type SeriesEdit = z.output<typeof seriesEdit>;
export type SeriesDelete = z.output<typeof seriesDelete>;
export type NewBlockInput = z.output<typeof newBlockInput>;
export type BlockPatch = z.output<typeof blockPatch>;
export type RangeQuery = z.output<typeof rangeQuery>;
export type CalendarQuery = z.output<typeof calendarQuery>;

/** Không gửi ngày thì là hôm nay theo múi giờ hồ sơ. */
export const dailyQuery = z.strictObject({ date: localDate.optional() });
