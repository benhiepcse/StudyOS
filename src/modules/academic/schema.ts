import { z } from "zod";
import type { Module } from "@/shared/glass/materials";
import { MAX_NAME } from "./outline";
import { DIFFICULTIES } from "./tree";

// Mọi đầu vào dùng strictObject: trường lạ bị từ chối, để người gọi không tưởng nó đã được lưu.

/** Màu của môn: khóa của 12 màu module (`--mod-…` trong tokens.css). Database kiểm tra cùng danh sách này. */
export const SUBJECT_COLORS = [
  "dashboard", "courses", "tasks", "calendar", "focus", "hub",
  "analytics", "documents", "ai", "grades", "goals", "exams",
] as const satisfies readonly Module[];
export type SubjectColor = (typeof SUBJECT_COLORS)[number];

/** `normalize`: chữ dán từ macOS có thể dùng dấu rời, nhìn giống hệt nhưng so sánh và tìm kiếm không khớp. */
const name = (label: string, max: number) =>
  z
    .string(`Nhập tên ${label}.`)
    .normalize()
    .trim()
    .min(1, `Nhập tên ${label}.`)
    .max(max, `Tên ${label} dài tối đa ${max} ký tự.`);

/** Rỗng hoặc null nghĩa là không có ghi chú. */
const notes = z
  .string("Ghi chú phải là chữ.")
  .normalize()
  .trim()
  .max(5000, "Ghi chú dài tối đa 5000 ký tự.")
  .transform((text) => text || null)
  .nullable()
  .optional();

const semesterId = z.guid("Chọn học kỳ.");
const subjectId = z.guid("Chọn môn học.");
const color = z.enum(SUBJECT_COLORS, "Chọn một màu trong bảng màu.");

/** Lệnh sửa rỗng sẽ tăng phiên bản mà không đổi gì, làm thiết bị khác bị báo xung đột vô cớ. */
const hasChange = (input: object) => Object.values(input).some((value) => value !== undefined);
const NO_CHANGE = "Không có thay đổi nào để lưu.";

export const semesterInput = z.strictObject({ name: name("học kỳ", 80) });

/** Gửi đúng một trong hai: `semesterId` có sẵn, hoặc `newSemester` để tạo luôn học kỳ. */
export const newSubjectInput = z
  .strictObject({
    semesterId: semesterId.optional(),
    newSemester: z.strictObject({ name: name("học kỳ", 80) }, "Nhập tên học kỳ.").optional(),
    name: name("môn học", 120),
    color,
    notes,
  })
  .refine((input) => !input.semesterId !== !input.newSemester, { path: ["semesterId"], error: "Chọn học kỳ." });

/** Trường không gửi thì giữ nguyên. */
export const subjectPatch = z
  .strictObject({
    semesterId: semesterId.optional(),
    name: name("môn học", 120).optional(),
    color: color.optional(),
    notes,
    archived: z.boolean("Giá trị lưu trữ phải là đúng hoặc sai.").optional(),
  })
  .refine(hasChange, NO_CHANGE);

export const subjectQuery = z.strictObject({
  includeArchived: z
    .enum(["true", "false"], "Chỉ nhận true hoặc false.")
    .transform((value) => value === "true")
    .optional(),
});

const DURATION = "Thời lượng phải là số phút nguyên từ 5 đến 60000.";
const topicId = z.guid("Chọn một chủ đề.");
/** Cho phép dán "vnexpress.net/bai" không có https://, nhưng chỉ nhận http và https: liên kết này được bấm. */
const link = z
  .string("Liên kết phải là chữ.").trim().max(2000, "Liên kết dài tối đa 2000 ký tự.")
  .transform((text) => (text && !/^[a-z][a-z\d+.-]*:/i.test(text) ? `https://${text}` : text))
  .refine((text) => !text || (/^https?:\/\//i.test(text) && URL.canParse(text)), "Nhập một địa chỉ web, ví dụ https://example.com.")
  .transform((text) => text || null).nullable().optional();
const topicFields = {
  notes,
  durationMin: z.int(DURATION).min(5, DURATION).max(60_000, DURATION).nullable().optional(),
  difficulty: z.enum(DIFFICULTIES, "Chọn độ khó.").optional(),
  priority: z.enum(["low", "medium", "high"], "Chọn mức ưu tiên.").optional(),
  link,
  /** Thay cả danh sách. */
  needs: z.array(topicId, "Chọn bài cần học trước.").max(50, "Chọn tối đa 50 bài.").optional(),
};
/** Chỗ trong các con của `parentId` (null: ngay dưới môn), từ 0. */
const place = {
  parentId: topicId.nullable().optional(),
  /** Đồng ý chuyển task của `parentId` sang bài con đầu tiên, khi nó đang là bài. */
  moveTask: z.boolean("Giá trị phải là đúng hoặc sai.").optional(),
};
const index = z.int("Chọn một vị trí.").min(0, "Chọn một vị trí.");

export const newTopicInput = z.strictObject({ subjectId, name: name("chủ đề", MAX_NAME), ...topicFields, ...place, index: index.optional() });
export const topicPatch = z.strictObject({ name: name("chủ đề", MAX_NAME).optional(), ...topicFields }).refine(hasChange, NO_CHANGE);
export const pasteTopicsInput = z.strictObject({ subjectId, ...place, text: z.string("Dán danh sách vào đây.").max(100_000, "Danh sách dài quá 100.000 ký tự.") });
export const moveTopicInput = z.strictObject({ ...place, parentId: topicId.nullable(), index });
export const lessonTaskInput = z.strictObject({ done: z.boolean("Giá trị đánh dấu phải là đúng hoặc sai.").optional() });
export const topicQuery = z.strictObject({ subjectId });

export type SemesterInput = z.output<typeof semesterInput>;
export type NewSubjectInput = z.output<typeof newSubjectInput>;
export type SubjectPatch = z.output<typeof subjectPatch>;
export type NewTopicInput = z.output<typeof newTopicInput>;
export type TopicPatch = z.output<typeof topicPatch>;
export type PasteTopicsInput = z.output<typeof pasteTopicsInput>;
export type MoveTopicInput = z.output<typeof moveTopicInput>;
