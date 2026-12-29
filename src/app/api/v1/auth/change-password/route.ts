import { z } from "zod";
import { passwordForAuth } from "@/shared/auth/account";
import { apiError, authRoute, newPassword, PASSWORD_STEP_MS } from "@/shared/auth/route";
import { authClient, CLEANUP_BUDGET_MS, cleanUp, sessionUser } from "@/shared/auth/session";
import { ApiError, invalid } from "@/shared/http/errors";

export const POST = authRoute({
  input: z.object({ currentPassword: z.string().min(1), newPassword }),
  run: async ({ input, store, headers, limit }) => {
    const client = authClient(store, headers, limit.signal);
    const user = await sessionUser(client);
    if (!user) throw new ApiError("UNAUTHENTICATED", 401);

    const currentPassword = passwordForAuth(input.currentPassword);
    // Kiểm tra mật khẩu hiện tại bằng một lần đăng nhập riêng, không đụng cookie, nên chịu đúng giới hạn
    // số lần thử của đăng nhập, và vẫn có hiệu lực với phiên khôi phục hay khi Auth chưa bật
    // `require_current_password`.
    const wrongPassword = () => invalid({ currentPassword: ["Mật khẩu hiện tại không đúng."] });
    const probe = authClient({ getAll: () => [], set: () => {} }, headers, limit.signal);
    const { error: wrong } = await probe.auth.signInWithPassword({
      email: user.email ?? "",
      password: currentPassword,
    });
    if (wrong?.code === "invalid_credentials") throw wrongPassword();
    if (wrong) throw apiError(wrong);

    limit.atLeast(PASSWORD_STEP_MS);
    const { error } = await client.auth.updateUser({
      password: input.newPassword,
      current_password: currentPassword,
    });
    // Auth đã hủy các phiên khác, gồm cả phiên vừa mở để kiểm tra, cùng lúc đổi mật khẩu; gọi thêm để không phụ thuộc
    // vào điều đó. Mật khẩu không đổi thì chỉ đóng phiên kiểm tra.
    limit.atLeast(CLEANUP_BUDGET_MS);
    await cleanUp("không đóng được các phiên khác", store, async (buffer, signal) =>
      error
        ? probe.auth.signOut({ scope: "local" })
        : authClient(buffer, headers, signal).auth.signOut({ scope: "others" }),
    );
    if (error?.code === "current_password_invalid") throw wrongPassword();
    if (error?.code === "same_password") throw invalid({ newPassword: ["Mật khẩu mới phải khác mật khẩu hiện tại."] });
    if (error) throw apiError(error, "newPassword");
  },
});
