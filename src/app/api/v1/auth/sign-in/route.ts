import { createHash } from "node:crypto";
import { z } from "zod";
import { passwordForAuth } from "@/shared/auth/account";
import { safeNext } from "@/shared/auth/paths";
import { apiError, authRoute, displayName, email, settle } from "@/shared/auth/route";
import { authClient, CLEANUP_BUDGET_MS, cleanUp, type CookieStore, recoveryState, sessionEnded } from "@/shared/auth/session";
import { withWorker } from "@/shared/db/worker";
import { ApiError } from "@/shared/http/errors";

export const POST = authRoute({
  input: z.object({ email, password: z.string().min(1), next: z.string().optional() }),
  run: async ({ input, store, headers, limit }) => {
    const started = performance.now();
    const before = store.getAll();
    // Đếm theo tên gõ vào, kể cả tên không có tài khoản, nên câu trả lời không cho biết tài khoản nào có thật.
    const key = createHash("sha256").update(input.email).digest("hex");
    const [{ blocked }] = await withWorker((tx) => tx<{ blocked: boolean }[]>`select app.sign_in_blocked(${key}) as blocked`);
    if (blocked) throw new ApiError("RATE_LIMITED", 429);
    const { data, error } = await authClient(store, headers, limit.signal).auth.signInWithPassword({
      email: input.email,
      password: passwordForAuth(input.password),
    });
    // Auth báo tài khoản bị khóa trước khi so mật khẩu, nên nói ra sẽ lộ email có tài khoản.
    if (error?.code === "invalid_credentials" || error?.code === "user_banned") {
      await withWorker((tx) => tx`select app.sign_in_failed(${key})`);
      await settle(started, 500);
      throw new ApiError("INVALID_CREDENTIALS", 401);
    }
    // Auth chỉ báo điều này sau khi mật khẩu đã đúng.
    if (error?.code === "email_not_confirmed") throw new ApiError("EMAIL_NOT_CONFIRMED", 403);
    if (error) throw apiError(error);

    // Từ đây người dùng đã đăng nhập, nên hai việc còn lại không được làm câu trả lời thất bại.
    limit.atLeast(CLEANUP_BUDGET_MS);
    const [name] = await Promise.all([displayName(data.user), endRecovery(before, headers)]);
    return { name, next: safeNext(input.next) };
  },
});

/**
 * Cookie cũ có thể mang một phiên khôi phục, loại phiên mà Auth cho đổi mật khẩu không cần mật khẩu cũ và không có thời
 * hạn. Cookie đó vừa bị thay, nên sau lúc này không còn chỗ nào trong app kết thúc được phiên ấy.
 */
async function endRecovery(before: ReturnType<CookieStore["getAll"]>, headers: Headers): Promise<void> {
  // Không ghi gì vào câu trả lời: cookie ở đó là của phiên mới.
  const old: CookieStore = { getAll: () => before, set: () => {} };
  await cleanUp("không hủy được phiên khôi phục", old, async (buffer, signal) => {
    const client = authClient(buffer, headers, signal);
    if ((await recoveryState(client)) === "none") return { error: null };
    const { error } = await client.auth.signOut({ scope: "local" });
    return { error: error && !sessionEnded(error) ? error : null };
  });
}
