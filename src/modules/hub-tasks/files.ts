import { ApiError } from "@/shared/http/errors";

// Luật về file của Hub, dùng chung cho server và trình duyệt.

export const MAX_FILE = 25 * 1024 * 1024; // như CHECK trong 0024_hub_docs.sql
export const HUB_SPACE = 500 * 1024 * 1024;

const OFFICE = "application/vnd.openxmlformats-officedocument.";
/** Đuôi file được nhận, và loại nội dung gửi kèm khi tải về. */
export const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: `${OFFICE}wordprocessingml.document`, pptx: `${OFFICE}presentationml.presentation`, xlsx: `${OFFICE}spreadsheetml.sheet`,
  doc: "application/msword", ppt: "application/vnd.ms-powerpoint", xls: "application/vnd.ms-excel",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  zip: "application/zip",
};
export const ACCEPT = Object.keys(FILE_TYPES).map((ext) => `.${ext}`).join(",");

export const extOf = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? "";

/** Tên để lưu: không còn đường dẫn, ký tự điều khiển hay ký tự đảo chiều chữ (thứ làm "gpj.exe" trông như "exe.jpg"). Tên quá dài thì cắt phần trước đuôi. */
export function cleanName(typed: string): string {
  const name = typed.toWellFormed().normalize().replace(/^.*[/\\]/s, "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim(), ext = extOf(name);
  const letters = [...name];
  return letters.length <= 150 ? name : `${letters.slice(0, 149 - [...ext].length).join("").trimEnd()}.${ext}`;
}

/** Biết ngay từ tên và dung lượng, trước khi gửi. Server còn xem chính nội dung file. */
export function fileProblem(name: string, size: number): ApiError | undefined {
  if (!Object.hasOwn(FILE_TYPES, extOf(cleanName(name)))) return new ApiError("FILE_TYPE", 422);
  if (size > MAX_FILE) return new ApiError("FILE_TOO_LARGE", 413);
  if (!size) return new ApiError("FILE_INVALID", 422);
}

export function sizeText(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1000) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${(mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)).toLocaleString("vi-VN")} MB`;
}
