import { accessToken } from "@/shared/auth/session";
import { ApiError } from "@/shared/http/errors";
import { respond } from "@/shared/http/request";

/**
 * Token để mở kênh đồng bộ. Cookie phiên là HttpOnly nên trình duyệt không tự đọc được. Token này có quyền của cả
 * phiên ở dịch vụ Auth cho tới khi hết hạn, nên chỉ giữ trong bộ nhớ trang: không ghi vào localStorage, URL hay log.
 * Refresh token không bao giờ rời cookie.
 */
export const GET = (request: Request) =>
  respond(request, async () => {
    const token = await accessToken();
    if (!token) throw new ApiError("UNAUTHENTICATED", 401);
    return token;
  });
