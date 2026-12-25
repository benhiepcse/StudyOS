import { isAuthError } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { isPublicPath, signInPath } from "@/shared/auth/paths";
import { authClient, type CookieStore, limited, logAuth, recoveryState, sessionUser, unavailable } from "@/shared/auth/session";

const LIMIT_MS = 5000;

/** Trước mỗi trang của app: làm mới phiên và đưa người chưa đăng nhập về trang đăng nhập. */
export async function proxy(request: NextRequest): Promise<Response> {
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const writes: Parameters<CookieStore["set"]>[] = [];
  const store: CookieStore = {
    getAll: () => request.cookies.getAll(),
    set: (name, value, options) => {
      request.cookies.set(name, value); // để trang phía sau thấy token mới
      writes.push([name, value, options]);
    },
  };
  let user: Awaited<ReturnType<typeof sessionUser>>;
  try {
    user = await limited(store, LIMIT_MS, async (buffer, { signal }) => {
      const client = authClient(buffer, request.headers, signal);
      const found = await sessionUser(client);
      if (!found || (await recoveryState(client)) !== "expired") return found;
      // Auth cho phiên khôi phục đổi mật khẩu mà không hỏi mật khẩu cũ, không có thời hạn. Quá một giờ thì kết thúc nó.
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      return null;
    });
  } catch (error) {
    if (!isAuthError(error)) throw error;
    logAuth("không kiểm tra được phiên", error);
    return unavailable();
  }

  const response = user
    ? NextResponse.next({ request })
    : NextResponse.redirect(new URL(signInPath(pathname + search), request.url));
  for (const write of writes) response.cookies.set(...write);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  // API tự kiểm tra phiên. File trong `public/` không cần phiên.
  matcher: "/((?!api(?:/|$)|_next/|.*\\.(?:avif|gif|ico|jpg|jpeg|js|json|png|svg|txt|webmanifest|webp|woff2|xml)$).*)",
};
