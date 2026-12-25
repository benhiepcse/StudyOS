import { authRoute } from "@/shared/auth/route";
import { authClient, bufferCookies, sessionEnded } from "@/shared/auth/session";

export const POST = authRoute({
  run: async ({ store, headers, limit }) => {
    // Thư viện xóa cookie trước khi gọi Auth. Giữ lại đến khi Auth đã hủy phiên, để lỗi thì còn bấm lại được.
    const { buffer, commit } = bufferCookies(store);
    const { error } = await authClient(buffer, headers, limit.signal).auth.signOut({ scope: "local" });
    // Phiên đã kết thúc từ trước thì việc đăng xuất đã xong; thư viện cũng đã xóa cookie của nó.
    if (error && !sessionEnded(error)) throw error;
    commit();
  },
});
