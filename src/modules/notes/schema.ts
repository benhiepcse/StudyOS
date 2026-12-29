import { z } from "zod";
import { cleanBody, MAX_NOTE_BYTES, type NoteNode } from "./domain";

// strictObject: trường lạ bị từ chối. Nội dung được dựng lại từ danh sách nút cho phép, nên không có gì khác lọt vào được.

const body = z.unknown().transform((value, ctx): NoteNode => {
  const clean = cleanBody(value);
  if (clean && Buffer.byteLength(JSON.stringify(clean)) <= MAX_NOTE_BYTES) return clean;
  ctx.addIssue({ code: "custom", message: clean ? "Ghi chú này quá dài. Hãy tách thành hai ghi chú." : "Nội dung ghi chú không hợp lệ." });
  return z.NEVER;
});
const folderId = z.guid("Không tìm thấy thư mục này.").nullable();

export const newNoteInput = z.strictObject({ body, folderId: folderId.default(null) });
export const notePatch = z.strictObject({ body: body.optional(), folderId: folderId.optional(), pinned: z.boolean().optional() })
  .refine((input) => Object.values(input).some((value) => value !== undefined), "Không có thay đổi nào để lưu.");

/** `folder`: mã thư mục, hoặc "trash" cho phần đã xóa gần đây. `after`: mã ghi chú cuối của trang trước. */
export const notesQuery = z.strictObject({
  folder: z.union([z.literal("trash"), z.guid()]).optional(),
  q: z.string().trim().max(200).optional(),
  after: z.guid().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const folderInput = z.strictObject({
  name: z.string("Nhập tên thư mục.").normalize().trim().min(1, "Nhập tên thư mục.").max(60, "Tên thư mục dài tối đa 60 ký tự."),
});

export type NewNoteInput = z.output<typeof newNoteInput>;
export type NotePatch = z.output<typeof notePatch>;
export type NotesQuery = z.output<typeof notesQuery>;
