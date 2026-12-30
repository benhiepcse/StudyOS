import { createHmac } from "node:crypto";

/**
 * Thứ gửi cho Auth thay cho mật khẩu người dùng gõ. Chỉ chạy ở server. Auth đòi ít nhất 8 ký tự, nên mật khẩu ngắn hơn
 * được biến đổi:
 * - App trên mạng: trộn với khóa bí mật `secret` (TOKEN_SECRET). Người gọi thẳng Auth, bỏ qua app, không biết khóa nên
 *   thử "1234" cũng không vào được; chỉ còn đường qua app, nơi sai 10 lần thì bị chặn. Đổi khóa này thì tài khoản có mật
 *   khẩu ngắn phải đặt lại mật khẩu.
 * - Bản trên máy (`secret` là null): nối thêm một đoạn cố định; việc này KHÔNG làm mật khẩu khó đoán hơn.
 */
export function passwordForAuth(password: string, secret: string | null | undefined): string {
  if (password.length >= 8) return password;
  if (secret === null) return `studyos-short:${password}`;
  if (!secret) throw new Error("Thiếu TOKEN_SECRET cho mật khẩu ngắn hơn 8 ký tự.");
  return `s:${createHmac("sha256", secret).update(`password:${password}`).digest("base64url")}`;
}
