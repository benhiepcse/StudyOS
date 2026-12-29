import type { QueryClient } from "@tanstack/react-query";

/** Khóa của các dữ liệu mang số phiên bản của HỒ SƠ: hồ sơ, và giờ rảnh. */
export const ME = ["me"], AVAILABILITY = ["availability"];

/**
 * Các form ở Cài đặt cùng tăng một số phiên bản. Vừa lưu ở form này thì đưa số mới cho các form khác, để lần lưu ở đó không bị coi là
 * trùng với chính mình. Chỉ khi đó là số kế tiếp: cách xa hơn nghĩa là còn ai khác đã sửa, và form kia phải tải lại.
 */
export function shareVersion(cache: QueryClient, version: number): void {
  for (const queryKey of [ME, AVAILABILITY]) {
    cache.setQueryData<{ version: number }>(queryKey, (old) => (old && old.version === version - 1 ? { ...old, version } : old));
  }
}
