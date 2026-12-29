import { createHash, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/shared/http/errors";
import { respond } from "@/shared/http/request";
import { runMinute } from "@/shared/jobs/runner";

/** Cho Cron gọi mỗi phút một lần. Sai khóa, chưa đặt khóa hay khóa ngắn hơn 32 ký tự đều trả 404, như thể đường dẫn này không có. */
export const POST = (request: Request): Promise<Response> =>
  respond(request, async () => {
    if (!allowed(request.headers.get("authorization"))) throw new ApiError("NOT_FOUND", 404);
    return { ran: await runMinute() };
  });

function allowed(header: string | null): boolean {
  const secret = process.env.JOBS_SECRET;
  if (!secret || secret.length < 32 || !header) return false;
  // timingSafeEqual cần hai bên cùng độ dài, nên so bản băm.
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
