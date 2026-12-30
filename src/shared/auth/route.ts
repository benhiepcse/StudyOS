import type { AuthError, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { type ZodType, z } from "zod";
import { withActor } from "@/shared/db/client";
import { ApiError, invalid } from "@/shared/http/errors";
import { parse, parseJson, respond, sameOrigin } from "@/shared/http/request";
import { accountLabel, addressOf, isLocal, minPassword } from "./account";
import { passwordForAuth } from "./password";
import { API_LIMIT_MS, type CookieStore, type Limit, limited } from "./session";

/** Tên tài khoản hoặc email, thành địa chỉ mà Auth lưu. */
export const email = z.string().transform(addressOf).pipe(z.email().max(254));

/** Mật khẩu như Auth lưu, xem `./password`. */
export const forAuth = (password: string) => passwordForAuth(password, isLocal() ? null : process.env.TOKEN_SECRET);

/** Mật khẩu mới. Auth từ chối mật khẩu dài hơn 72 byte, vì bcrypt bỏ phần sau đó. */
export const newPassword = z
  .string()
  .min(1, "Nhập mật khẩu mới.")
  .refine((value) => value.length >= minPassword(), `Mật khẩu cần ít nhất ${minPassword()} ký tự.`)
  .refine((value) => Buffer.byteLength(value) <= 72, "Mật khẩu quá dài.")
  .transform(forAuth);

/** Thời gian chờ tối thiểu cho lệnh đặt mật khẩu: đã gửi đi thì phải biết kết quả, dù đã gần hết giờ. */
export const PASSWORD_STEP_MS = 5000;

type Context<I> = { input: I; store: CookieStore; headers: Headers; origin: string; limit: Limit };

/**
 * Route đăng nhập: không có người dùng nên không dùng `route()`, nhưng chung hợp đồng trả lời và log.
 * Bắt buộc có `Origin` đúng, vì trang khác có thể đăng nhập nạn nhân vào tài khoản của kẻ tấn công
 * mà không cần cookie nào.
 */
export function authRoute<I = undefined>(opts: { input?: ZodType<I>; run: (ctx: Context<I>) => Promise<unknown> }) {
  return (request: Request): Promise<Response> =>
    respond(request, async () => {
      if (!sameOrigin(request)) throw new ApiError("FORBIDDEN", 403);
      const input = opts.input ? parse(opts.input, parseJson(await request.text())) : (undefined as I);
      const { headers } = request;
      const origin = headers.get("origin")!;
      return limited(await cookies(), API_LIMIT_MS, (store, limit) =>
        opts.run({ input, store, headers, origin, limit }),
      );
    });
}

/** Lỗi chung của Auth theo hợp đồng API. Lỗi không nhận ra được giữ nguyên, để thành 500 và có log. */
export function apiError(error: AuthError, passwordField = "password"): Error {
  if (error.status === 429) return new ApiError("RATE_LIMITED", 429);
  if (error.code === "weak_password") return invalid({ [passwordField]: ["Mật khẩu này dễ đoán. Chọn mật khẩu khác."] });
  return error;
}

/** Chờ đến khi đủ `ms` kể từ `started`, để thời gian trả lời không cho biết email có tài khoản hay không. */
export async function settle(started: number, ms: number): Promise<void> {
  await new Promise((done) => setTimeout(done, started + ms - performance.now()));
}

/**
 * Tên hiển thị trong hồ sơ. Gọi khi cookie phiên đã được đặt, nên không bao giờ ném lỗi: người dùng đã
 * đăng nhập rồi thì không thể nhận câu trả lời thất bại chỉ vì chưa đọc được tên, hay phải chờ quá 2 giây.
 */
export async function displayName(user: User): Promise<string> {
  try {
    const slow = new Promise<never>((_, reject) => setTimeout(() => reject({ code: "timeout" }), 2000));
    const reading = withActor(user.id, (tx) => tx`select display_name from app.profiles`);
    const [profile] = await Promise.race([reading, slow]);
    return profile.display_name;
  } catch (error) {
    const { name, code } = error as { name?: string; code?: string };
    console.error(`[auth] không đọc được hồ sơ: ${code ?? name}`);
    const given: unknown = user.user_metadata.display_name;
    return (typeof given === "string" && given.trim()) || accountLabel(user.email ?? "").split("@")[0] || "Bạn";
  }
}
