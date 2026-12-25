import { cookies } from "next/headers";
import { authClient, logAuth, unavailable } from "@/shared/auth/session";

// Location tương đối: phía sau proxy, địa chỉ trong `request.url` có thể là địa chỉ nội bộ.
const go = (path: string) =>
  new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

/** Nơi liên kết trong thư khôi phục đưa trình duyệt về: đổi mã một lần lấy phiên khôi phục. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (!code) return go("/recover?error=link");
  const flowId = params.get("sb_flow_id");
  const client = authClient(await cookies(), request.headers);
  const { error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (!error) return go("/reset");
  if (error.status === 429) return go("/recover?error=rate_limited");
  if (error.status && error.status < 500) return go("/recover?error=link");
  logAuth("không đổi được mã khôi phục", error);
  return unavailable();
}
