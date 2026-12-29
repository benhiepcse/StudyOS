import { command, visibleHub } from "@/modules/hubs/service";
import { type Tx, withActor } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import { downloadUrl, peek, uploadUrl } from "@/shared/storage";
import type { FileDTO } from "./domain";
import { cleanName, extOf, FILE_TYPES, fileProblem } from "./files";

// Nội dung file nằm trong kho file (src/shared/storage.ts), không vào DTO, nhật ký hay log. App không mở và không quét virus: chỉ xem nội dung có đúng loại mà đuôi file nói.

/** File của một task, của cả Hub (gồm file trong các task còn sống), hoặc đúng một file. Mới trước. */
export async function readFiles(tx: Tx, by: { taskId: string } | { hubId: string } | { id: string }): Promise<FileDTO[]> {
  const rows = await tx`
    select f.id, f.name, f.size, f.uploaded_by as "uploadedBy", f.created_at as "createdAt", f.task_id as "taskId", t.title as "taskTitle"
    from app.hub_files f left join app.hub_tasks t on t.id = f.task_id
    where (f.task_id is null or t.deleted_at is null)
      and ${"id" in by ? tx`f.id = ${by.id}` : "taskId" in by ? tx`f.task_id = ${by.taskId}` : tx`f.hub_id = ${by.hubId}`}
    order by f.created_at desc, f.id`;
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }) as FileDTO);
}

/** Các file Office mới là file zip có một thư mục riêng; tên thư mục nằm trong file mà không bị nén. */
const FOLDERS: Record<string, string> = { docx: "word/", pptx: "ppt/", xlsx: "xl/" };
function matches(ext: string, head: Buffer, tail: Buffer): boolean {
  const starts = (hex: string) => head.subarray(0, hex.length / 2).toString("hex") === hex;
  if (ext === "pdf") return head.subarray(0, 1024).includes("%PDF-");
  if (ext === "png") return starts("89504e470d0a1a0a");
  if (ext === "jpg" || ext === "jpeg") return starts("ffd8ff");
  if (ext === "webp") return starts("52494646") && head.toString("latin1", 8, 12) === "WEBP";
  // Mục lục của file zip nằm ở cuối, và có tên mọi thư mục.
  if (ext in FOLDERS) return starts("504b0304") && (head.includes(FOLDERS[ext]) || tail.includes(FOLDERS[ext]));
  if (ext === "zip") return starts("504b0304") || starts("504b0506"); // dạng sau là file zip rỗng
  return starts("d0cf11e0a1b11ae1"); // doc, ppt, xls
}

/** Bước một: ghi phiếu gửi. Địa chỉ gửi được ký sau khi phiếu đã lưu, xem `uploadTicket`. */
export async function startUpload(tx: Tx, to: { hubId: string } | { taskId: string }, input: { name: string; size: number }): Promise<{ object: string }> {
  const name = cleanName(input.name), problem = fileProblem(name, input.size);
  if (problem) throw problem;
  const [{ object }] = await command(tx`
    select app.start_hub_upload(${"hubId" in to ? to.hubId : null}, ${"taskId" in to ? to.taskId : null}, ${name}, ${input.size}) as object`);
  return { object };
}

export const uploadTicket = async ({ object }: { object: string }) => ({ object, url: await uploadUrl(object) });

/** Bước hai, sau khi trình duyệt đã gửi xong: xem thứ nằm trong kho có đúng như phiếu nói không. */
export async function finishUpload(tx: Tx, object: string): Promise<FileDTO> {
  const [ticket] = await tx<{ name: string; size: number }[]>`select * from app.hub_upload(${object})`;
  if (!ticket) throw new ApiError("NOT_FOUND", 404);
  // shortcut: hỏi kho trong lúc còn giữ kết nối database; tách ra khi nhiều người gửi file cùng lúc làm chậm app.
  const found = await peek(object);
  if (!found || found.size !== ticket.size || !matches(extOf(ticket.name), found.head, found.tail)) throw new ApiError("FILE_INVALID", 422);
  const [{ id }] = await command(tx`select app.finish_hub_upload(${object}) as id`);
  const [file] = await readFiles(tx, { id });
  return file;
}

export async function removeFile(tx: Tx, id: string): Promise<void> {
  await command(tx`select app.remove_hub_file(${id})`);
}

type Opened = { id: string; name: string; size: number; object: string | null };
const PIECE = 1024 * 1024;
const visible = (tx: Tx, id: string) => tx`f.id = ${id} and (f.task_id is null or exists (select 1 from app.hub_tasks t where t.id = f.task_id and t.deleted_at is null))`;

export async function openFile(tx: Tx, id: string): Promise<Opened> {
  const [row] = await tx<Opened[]>`select f.id, f.name, f.size, f.object from app.hub_files f where ${visible(tx, id)}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/** Từng MB một, theo tốc độ người tải: không giữ cả file trong bộ nhớ, và không giữ kết nối nào giữa hai lần đọc. */
function contentOf({ id, size }: Opened, userId: string): ReadableStream<Uint8Array> {
  let from = 0;
  return new ReadableStream({
    async pull(controller) {
      const [row] = await withActor(userId, (tx) => tx<{ piece: Buffer }[]>`select substring(f.body from ${from + 1}::int for ${PIECE}::int) as piece from app.hub_files f where ${visible(tx, id)}`);
      if (!row) throw new Error("File đã bị xóa trong lúc tải."); // trình duyệt báo tải hỏng, không để lại file cụt
      from += row.piece.length;
      controller.enqueue(new Uint8Array(row.piece));
      if (from >= size) controller.close();
    },
  }, { highWaterMark: 1 });
}

/**
 * Luôn là file tải về, không bao giờ mở ngay trong trang của app: nội dung do người khác đưa lên. File trong kho thì chuyển
 * người tải tới đó; file cũ còn trong database thì gửi từ đây.
 */
export async function fileResponse(file: Opened, userId: string): Promise<Response> {
  const { name, size, object } = file;
  if (object) return new Response(null, { status: 303, headers: { Location: await downloadUrl(object, name), "Cache-Control": "private, no-store" } });
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(contentOf(file, userId), {
    headers: {
      "Content-Type": FILE_TYPES[extOf(name)] ?? "application/octet-stream",
      "Content-Length": String(size),
      "Content-Disposition": `attachment; filename="file.${extOf(name)}"; filename*=UTF-8''${encoded}`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
