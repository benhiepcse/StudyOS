import { type AuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { after } from "next/server";
import { z } from "zod";
import { nameOnly } from "@/shared/auth/account";
import { authRoute, email, settle } from "@/shared/auth/route";
import { authClient, logAuth } from "@/shared/auth/session";
import { ApiError } from "@/shared/http/errors";

const logFailure = (error: AuthError | null) => {
  if (error) logAuth("không gửi thư khôi phục", error);
};

/**
 * Luôn trả lời giống nhau, vào cùng một lúc, dù email có tài khoản hay không: chỉ email có tài khoản mới
 * phải chờ gửi thư. Chưa gửi xong khi đến hạn thì việc gửi chạy tiếp sau câu trả lời.
 */
export const POST = authRoute({
  input: z.object({ email }),
  run: async ({ input, store, headers, origin }) => {
    const deadline = settle(performance.now(), 1500);
    if (nameOnly(input.email)) return void (await deadline); // không có hộp thư nào để gửi
    // Mọi cookie mà liên kết cần đều được ghi trước khi thư viện gọi Auth, nên kịp đi cùng câu trả lời.
    // Khi gửi lỗi, thư viện rút lại chúng, mà lỗi đó chỉ xảy ra với email có tài khoản. Chỉ giữ lần ghi đầu
    // của mỗi cookie để hai trường hợp giống nhau, và để không ghi gì sau khi đã trả lời.
    const written = new Set<string>();
    const client = authClient(
      {
        getAll: () => store.getAll(),
        set: (name, value, options) => {
          if (!written.has(name)) store.set(name, value, options);
          written.add(name);
        },
      },
      headers,
    );
    const sending = client.auth
      .resetPasswordForEmail(input.email, { redirectTo: `${origin}/auth/callback` })
      .then(({ error }) => ({ error }));

    const sent = await Promise.race([sending, deadline]);
    if (!sent) {
      after(async () => logFailure((await sending).error));
      return;
    }
    const { error } = sent;
    if (error?.code === "over_request_rate_limit") throw new ApiError("RATE_LIMITED", 429);
    // Không tới được Auth thì báo lỗi. 500 và 504 là Auth hỏng khi đang gửi thư, chỉ xảy ra với email có thật.
    if (error && isAuthRetryableFetchError(error) && ![500, 504].includes(error.status ?? 0)) throw error;
    logFailure(error);
    await deadline;
  },
});
