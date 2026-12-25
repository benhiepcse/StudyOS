export { fieldErrors, messageOf, unanswered } from "@/shared/http/problems";

export const EMAIL_SHAPE = "Email chưa đúng. Ví dụ đúng: ten@example.com";

/** The same rule as the server's `email`, loosely: only what is surely not an address is stopped here. */
export function emailProblem(email: string): string | undefined {
  if (!email.trim()) return "Nhập email của bạn.";
  if (!/^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(email)) return EMAIL_SHAPE;
}

/** What is wrong with a new password. The server checks this again, and more. */
export function passwordProblem(password: string): string | undefined {
  if (!password) return "Nhập mật khẩu mới.";
  if (password.length < 8) return "Dùng ít nhất 8 ký tự.";
}
