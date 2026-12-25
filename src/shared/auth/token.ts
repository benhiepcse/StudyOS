import { createHash, createHmac } from "node:crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const LENGTH = 26; // 26 × 5 = 130 bit

/**
 * Mã mời vào Hub. Server tính lại được từ `id`, nên người có quyền sao chép lại mã lúc nào cũng được
 * mà database chỉ giữ `digestOf(mã)`. Đổi `TOKEN_SECRET` làm hỏng mọi mã đã gửi.
 */
export function tokenFor(kind: "invite", id: string): string {
  const secret = process.env.TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new Error("TOKEN_SECRET thiếu hoặc ngắn hơn 32 ký tự. Xem .env.example.");
  const mac = createHmac("sha256", secret).update(`${kind}:${id}`).digest();
  let token = "";
  for (let bit = 0; token.length < LENGTH; bit += 5) {
    token += ALPHABET[(mac.readUInt16BE(bit >> 3) >> (11 - (bit & 7))) & 31];
  }
  return token;
}

export function digestOf(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

/** Mã trong chữ người dùng gõ hoặc dán: bỏ khoảng trắng, gạch nối, chữ hoa. Không đúng dạng thì `null`. */
export function readToken(text: string): string | null {
  const token = text.replace(/[\s-]/g, "").toLowerCase();
  return /^[a-z2-7]{26}$/.test(token) ? token : null;
}
