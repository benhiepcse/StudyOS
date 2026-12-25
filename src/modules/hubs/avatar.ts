import sharp from "sharp";
import { type Tx, withActor } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { HubDTO } from "./domain";
import { command, getHub, visibleHub } from "./service";

// Chỉ route của ảnh nạp file này, để trang khác không kéo theo sharp. Byte của ảnh không vào DTO, nhật ký hay log.

export const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const SIZE = 256;
const MAX_WAITING = 8;

let waiting = 0;
let last: Promise<unknown> = Promise.resolve();
/** Mỗi lúc một ảnh: một ảnh 40 triệu điểm loại interlaced chiếm tới 400 MB khi giải mã, vài ảnh cùng lúc là hết bộ nhớ của máy chủ. */
async function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  if (waiting >= MAX_WAITING) throw new ApiError("RATE_LIMITED", 429);
  waiting++;
  const turn = last.then(work);
  last = turn.catch(() => {});
  try {
    return await turn;
  } finally {
    waiting--;
  }
}

/** Định dạng theo những byte đầu, không theo tên file hay Content-Type. Nhờ vậy SVG, PDF, GIF không bao giờ tới được bộ giải mã. */
function isPhoto(bytes: Buffer): boolean {
  const ascii = (from: number, to: number) => bytes.toString("latin1", from, to);
  return ascii(0, 8) === "\x89PNG\r\n\x1a\n" || ascii(0, 3) === "\xff\xd8\xff" || (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP");
}

/** Ảnh vuông 256 × 256, WebP, đã xoay theo EXIF và không còn metadata (tọa độ, máy chụp). Ảnh động chỉ lấy khung đầu. */
export async function toAvatar(bytes: Buffer): Promise<Buffer> {
  if (!isPhoto(bytes)) throw new ApiError("IMAGE_INVALID", 422);
  try {
    return await oneAtATime(() => sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error", pages: 1 })
      .timeout({ seconds: 10 })
      .autoOrient()
      .resize(SIZE, SIZE, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Lỗi của sharp nói về nội dung file, nên không ghi lại.
    throw new ApiError("IMAGE_INVALID", 422);
  }
}

/** Người ngoài nhận 404 trước khi server bỏ công giải mã ảnh của họ. */
export async function readUpload(bytes: Buffer, { userId, params }: { userId: string; params: Record<string, string> }): Promise<Buffer> {
  await withActor(userId, (tx) => visibleHub(tx, params.id));
  return toAvatar(bytes);
}

/** `image` null là gỡ ảnh. */
export async function setAvatar(tx: Tx, hubId: string, version: number, image: Buffer | null): Promise<HubDTO> {
  await command(tx`select app.set_hub_avatar(${hubId}, ${version}, ${image})`);
  return getHub(tx, hubId);
}

type Avatar = { etag: string; image: Buffer | null };

/** RLS chỉ cho thành viên của một Hub còn sống đọc. `image` null khi trình duyệt đã có đúng bản này. */
export async function getAvatar(tx: Tx, hubId: string, ifNoneMatch: string | null): Promise<Avatar> {
  const known = [...(ifNoneMatch ?? "").matchAll(/"([^"]*)"/g)].map(([, etag]) => etag);
  const [row] = await tx<Avatar[]>`
    select etag, case when etag <> all (${known}::text[]) then image end as image from app.hub_avatars where hub_id = ${hubId}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/** `no-cache`: trình duyệt giữ bản sao nhưng phải hỏi lại mỗi lần, nên người vừa rời Hub không còn xem được. */
export function avatarResponse({ etag, image }: Avatar): Response {
  const headers = {
    ETag: `"${etag}"`,
    "Cache-Control": "private, no-cache",
    Vary: "Cookie",
    "X-Content-Type-Options": "nosniff",
  };
  if (!image) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(image), { headers: { ...headers, "Content-Type": "image/webp" } });
}
