// Tài khoản do chủ app cấp có thể chỉ là một tên, ví dụ "nguyenvanan". Supabase Auth chỉ biết email, nên tên được gắn
// một đuôi riêng, không gửi thư tới được. Chạy ở cả server và trình duyệt.

const DOMAIN = "@account.studyos.local";
const NAME = /^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/;

/** Địa chỉ mà Auth lưu cho thứ người dùng gõ: tên tài khoản hoặc email. */
export const addressOf = (typed: string) => { const text = typed.trim().toLowerCase(); return NAME.test(text) ? text + DOMAIN : text; };
/** Tài khoản này không có hộp thư nào. */
export const nameOnly = (address: string) => address.endsWith(DOMAIN);
/** Thứ người dùng nhận ra: tên của họ, hoặc email. */
export const accountLabel = (address: string) => (nameOnly(address) ? address.slice(0, -DOMAIN.length) : address);

/** Bản chạy trên máy, không phải app trên mạng. */
export const isLocal = (server = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(server);
/** Mật khẩu mới phải dài ít nhất chừng này. App trên mạng: 4. Bản chạy trên máy: chủ app cho đặt dài bao nhiêu cũng được. */
export const minPassword = (server?: string) => (isLocal(server) ? 1 : 4);
