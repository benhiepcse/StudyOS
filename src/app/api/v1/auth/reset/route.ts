import { z } from "zod";
import { safeNext } from "@/shared/auth/paths";
import { apiError, authRoute, newPassword, PASSWORD_STEP_MS } from "@/shared/auth/route";
import { authClient, CLEANUP_BUDGET_MS, cleanUp, recoveryState, sessionUser } from "@/shared/auth/session";
import { ApiError } from "@/shared/http/errors";

export const POST = authRoute({
  input: z.object({ password: newPassword }),
  run: async ({ input: { password }, store, headers, limit }) => {
    const client = authClient(store, headers, limit.signal);
    const email = (await sessionUser(client))?.email;
    if (!email || (await recoveryState(client)) !== "open") throw new ApiError("RECOVERY_REQUIRED", 403);

    limit.atLeast(PASSWORD_STEP_MS);
    const { error } = await client.auth.updateUser({ password });
    if (error?.code === "same_password") {
      // Người dùng chọn đúng mật khẩu họ muốn, nên vẫn là thành công. Nhưng Auth chỉ hủy các phiên khác khi mật khẩu
      // thật sự đổi, nên phải tự hủy; chưa hủy được thì báo lỗi để thử lại.
      const { error: signOutError } = await client.auth.signOut({ scope: "others" });
      if (signOutError) throw signOutError;
    } else if (error) throw apiError(error);

    // Mật khẩu đã đặt xong: từ đây luôn trả lời thành công.
    // Auth miễn hỏi mật khẩu hiện tại cho phiên khôi phục, không có thời hạn, nên đổi sang một phiên thường. Chỉ hủy
    // phiên khôi phục khi cookie của phiên mới đã có chỗ trong câu trả lời, để trình duyệt không giữ phiên đã chết.
    limit.atLeast(CLEANUP_BUDGET_MS);
    const swapped = await cleanUp("không thay được phiên khôi phục", store, (buffer, signal) =>
      authClient(buffer, headers, signal).auth.signInWithPassword({ email, password }),
    );
    if (swapped) {
      await cleanUp("không hủy được phiên khôi phục", store, (buffer, signal) =>
        authClient(buffer, headers, signal).auth.signOut({ scope: "others" }),
      );
    }
    return { next: safeNext(undefined) };
  },
});
