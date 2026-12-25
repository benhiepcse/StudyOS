import { invalid } from "@/shared/http/errors";
import type { WriteTx } from "./write";

/**
 * Môn còn sống của người đang gọi, hoặc lỗi 422 ở `field`. Mọi bảng có `subject_id` gọi hàm này trước khi ghi: khóa
 * ngoại chặn môn của người khác nhưng không biết đến xóa mềm.
 *
 * Nằm ở đây chứ không ở module academic để phụ thuộc chỉ đi một chiều: academic gọi các module có gắn môn (để gỡ
 * liên kết khi xóa môn), còn các module đó không gọi ngược lại academic.
 */
export async function existingSubject(tx: WriteTx, id: string, field = "subjectId"): Promise<void> {
  const [subject] = await tx`select 1 from app.subjects where id = ${id} and deleted_at is null`;
  if (!subject) throw invalid({ [field]: ["Không tìm thấy môn học này. Hãy chọn môn khác."] });
}
