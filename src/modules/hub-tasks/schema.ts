import { z } from "zod";
import { SUBJECT_COLORS } from "@/modules/academic/schema";
import { MAX_CALENDAR_DAYS, moment, optionalText, rangeOf } from "@/modules/calendar/schema";
import { TASK_PRIORITIES } from "@/modules/tasks/domain";
import { description, due, hasChange, minutes, NO_CHANGE, title } from "@/modules/tasks/schema";
import { localDate } from "@/shared/time/zone";
import { HUB_TASK_STATUSES } from "./domain";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.
// Các giới hạn trùng CHECK và hàm trong 0010_hub_tasks.sql, 0012_hub_overview.sql, 0013_hub_calendar.sql và 0014_hub_insight.sql.

const POINTS = "Điểm phải là số nguyên từ 0 đến 100.";
const sprintId = z.guid("Chọn một Sprint.").nullable();

/** Cả danh sách người làm, không phải phần thêm bớt. */
const assignees = z
  .array(z.strictObject({ userId: z.guid("Chọn một người.").toLowerCase(), isPrimary: z.boolean().default(false) }), "Chọn người làm.")
  .max(20, "Mỗi task có tối đa 20 người làm.")
  .refine((list) => new Set(list.map(({ userId }) => userId)).size === list.length, "Mỗi người chỉ được chọn một lần.")
  .refine((list) => list.filter(({ isPrimary }) => isPrimary).length <= 1, "Chỉ chọn một người chính.");

const fields = {
  title: title("task"),
  description: description.optional(),
  priority: z.enum(TASK_PRIORITIES, "Chọn mức ưu tiên.").optional(),
  due: due.nullable().optional(),
  estimatedMin: minutes("Ước lượng", 1).nullable().optional(),
  /** Khoảng dự kiến của nhóm; null là bỏ. */
  planned: z.strictObject({ start: moment, end: moment }, "Chọn ngày dự kiến.").nullable().optional(),
  points: z.int(POINTS).min(0, POINTS).max(100, POINTS).nullable().optional(),
  assignees: assignees.optional(),
};

/** Chỉ cần tên. Task mới luôn ở cột Cần làm. */
export const newHubTaskInput = z.strictObject({ ...fields, sprintId: sprintId.optional() });

/** Trường không gửi thì giữ nguyên; trạng thái và Sprint chỉ đổi qua `/move`. */
export const hubTaskPatch = z
  .strictObject({
    ...fields,
    title: fields.title.optional(),
    /** Rỗng hoặc null là hết bị chặn. */
    blockedReason: z
      .string("Lý do phải là chữ.")
      .normalize()
      .trim()
      .max(200, "Lý do dài tối đa 200 ký tự.")
      .transform((text) => text || null)
      .nullable()
      .optional(),
  })
  .refine(hasChange, NO_CHANGE);

/** `before`: đứng ngay trước task này; null là cuối; không gửi là giữ chỗ. `sprintId` null là Backlog. */
export const moveInput = z
  .strictObject({
    status: z.enum(HUB_TASK_STATUSES, "Chọn một cột.").optional(),
    sprintId: sprintId.optional(),
    before: z.guid("Vị trí không hợp lệ.").nullable().optional(),
  })
  .refine(hasChange, NO_CHANGE);

export const partInput = z.strictObject({ done: z.boolean("Giá trị đánh dấu phải là đúng hoặc sai.") });

const sprintFields = {
  name: z.string("Nhập tên Sprint.").normalize().trim().min(1, "Nhập tên Sprint.").max(80, "Tên Sprint dài tối đa 80 ký tự."),
  goal: z
    .string("Mục tiêu phải là chữ.")
    .normalize()
    .trim()
    .max(500, "Mục tiêu dài tối đa 500 ký tự.")
    .transform((text) => text || null)
    .nullable()
    .optional(),
  startOn: localDate,
  endOn: localDate,
};
/** Cùng ngày của năm sau; so bằng chữ nên 29/02 không cần xử lý riêng. */
const nextYear = (date: string) => `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;

export const newSprintInput = z
  .strictObject(sprintFields)
  .refine(({ startOn, endOn }) => endOn >= startOn, { path: ["endOn"], error: "Ngày kết thúc phải từ ngày bắt đầu trở đi." })
  .refine(({ startOn, endOn }) => endOn <= nextYear(startOn), { path: ["endOn"], error: "Sprint dài tối đa 1 năm." });

/** Hai ngày được so với nhau ở database, vì có thể chỉ gửi một ngày. */
export const sprintPatch = z.strictObject(sprintFields).partial().refine(hasChange, NO_CHANGE);

/** `moveTo` null: việc chưa xong về Backlog. Bắt buộc gửi, để không ai vô tình bỏ qua lựa chọn này. */
export const completeInput = z.strictObject({ moveTo: z.guid("Chọn nơi nhận việc chưa xong.").nullable() });

export const insightQuery = z.strictObject({ sprintId: z.guid("Chọn một Sprint.").optional() });

const retroBox = z
  .string("Nội dung phải là chữ.")
  .normalize()
  .trim()
  .max(2000, "Mỗi ô dài tối đa 2000 ký tự.")
  .transform((text) => text || null)
  .nullable();
/** Cả ba ô; rỗng hoặc null là để trống. */
export const retroInput = z.strictObject({ good: retroBox, bad: retroBox, next: retroBox });

export const dependencyInput = z.strictObject({ waitsFor: z.guid("Chọn một task.") });

const text = (max: number, empty: string, long: string) => z.string(empty).normalize().trim().min(1, empty).max(max, long);

const labelFields = {
  name: text(30, "Nhập tên nhãn.", "Tên nhãn dài tối đa 30 ký tự."),
  color: z.enum(SUBJECT_COLORS, "Chọn một màu trong bảng màu."),
};
export const newLabelInput = z.strictObject(labelFields);
export const labelPatch = z.strictObject(labelFields).partial().refine(hasChange, NO_CHANGE);
/** Cả danh sách nhãn của task, không phải phần thêm bớt. */
export const taskLabelsInput = z.strictObject({
  labelIds: z.array(z.guid("Chọn một nhãn.").toLowerCase(), "Chọn nhãn.").max(50, "Mỗi task có tối đa 50 nhãn."),
});

export const commentInput = z.strictObject({ body: text(2000, "Nhập bình luận.", "Bình luận dài tối đa 2000 ký tự.") });

const BAD_URL = "Nhập một địa chỉ bắt đầu bằng https:// hoặc http://.";
const LONG_URL = "Địa chỉ dài tối đa 2000 ký tự.";
export const newLinkInput = z.strictObject({
  // Lưu bản mà `URL` đọc ra: nó bỏ xuống dòng và tab, nên thứ được kiểm tra đúng là thứ trình duyệt sẽ mở.
  url: z.string(BAD_URL).trim().max(2000, LONG_URL)
    .transform((value, ctx) => {
      const url = URL.canParse(value) ? new URL(value) : null;
      if (url && ["https:", "http:"].includes(url.protocol)) return url.href;
      ctx.addIssue(BAD_URL);
      return z.NEVER;
    })
    .refine((href) => href.length <= 2000, LONG_URL),
  title: text(120, "Nhập tên link.", "Tên link dài tối đa 120 ký tự."),
});

export const newHubChecklistItem = z.strictObject({ title: title("việc nhỏ") });
/** `done` là giá trị muốn có, không phải lệnh đảo. `before` như ở `moveInput`. */
export const hubChecklistPatch = z
  .strictObject({
    title: title("việc nhỏ").optional(),
    done: partInput.shape.done.optional(),
    before: z.guid("Vị trí không hợp lệ.").nullable().optional(),
  })
  .refine(hasChange, NO_CHANGE);

const meetingFields = {
  title: text(120, "Nhập tên buổi họp.", "Tên buổi họp dài tối đa 120 ký tự."),
  start: moment,
  end: moment,
  location: optionalText("Địa điểm", 200),
  /** Rỗng hoặc null là không có. */
  link: z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), newLinkInput.shape.url.nullable()).optional(),
};
export const newHubEventInput = z.strictObject(meetingFields);
/** Hai đầu giờ được so với nhau ở database, vì có thể chỉ gửi một đầu. */
export const hubEventPatch = z.strictObject(meetingFields).partial().refine(hasChange, NO_CHANGE);
export const hubCalendarQuery = rangeOf(MAX_CALENDAR_DAYS, {});

const milestoneFields = { title: text(120, "Nhập tên mốc.", "Tên mốc dài tối đa 120 ký tự."), dueOn: localDate };
export const newMilestoneInput = z.strictObject(milestoneFields);
export const milestonePatch = z.strictObject({ ...milestoneFields, done: partInput.shape.done }).partial().refine(hasChange, NO_CHANGE);

export type RetroInput = z.output<typeof retroInput>;
export type NewHubEventInput = z.output<typeof newHubEventInput>;
export type HubEventPatch = z.output<typeof hubEventPatch>;
export type NewLabelInput = z.output<typeof newLabelInput>;
export type LabelPatch = z.output<typeof labelPatch>;
export type NewLinkInput = z.output<typeof newLinkInput>;
export type HubChecklistPatch = z.output<typeof hubChecklistPatch>;
export type NewMilestoneInput = z.output<typeof newMilestoneInput>;
export type MilestonePatch = z.output<typeof milestonePatch>;
export type NewHubTaskInput = z.input<typeof newHubTaskInput>;
export type HubTaskPatch = z.input<typeof hubTaskPatch>;
export type MoveInput = z.output<typeof moveInput>;
export type NewSprintInput = z.output<typeof newSprintInput>;
export type SprintPatch = z.output<typeof sprintPatch>;
