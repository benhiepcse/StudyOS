import { addressOf } from "@/shared/auth/account";

export { fieldErrors, messageOf, unanswered } from "@/shared/http/problems";

export const EMAIL_SHAPE = "Email chưa đúng. Ví dụ đúng: ten@example.com";

/** The same rule as the server's `email`, loosely: only what is surely not an address is stopped here. */
export function emailProblem(email: string): string | undefined {
  if (!email.trim()) return "Nhập email của bạn.";
  if (!/^\s*[^\s@]+@[^\s@]+\.[^\s@]+\s*$/.test(email)) return EMAIL_SHAPE;
}

/** For signing in: the name that the owner gave, or an email address. */
export const ACCOUNT_SHAPE = "Tên tài khoản chỉ có chữ không dấu, số, dấu chấm và gạch. Ví dụ: minhanh";
export function accountProblem(typed: string): string | undefined {
  if (!typed.trim()) return "Nhập tên tài khoản của bạn.";
  if (emailProblem(addressOf(typed))) return ACCOUNT_SHAPE;
}

/** What is wrong with a new password. The server checks this again, and more. */
export function passwordProblem(password: string): string | undefined {
  if (!password) return "Nhập mật khẩu mới.";
}
