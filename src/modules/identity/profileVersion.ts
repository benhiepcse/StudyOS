import type { QueryClient } from "@tanstack/react-query";

/** Khóa của các dữ liệu mang số phiên bản của HỒ SƠ: hồ sơ, và giờ rảnh. */
export const ME = ["me"], AVAILABILITY = ["availability"];

/**
 * Hai form ở Cài đặt cùng tăng một số phiên bản. Vừa lưu ở form này thì đưa số mới cho form kia, để lần lưu ở đó không bị coi là
 * trùng với chính mình. Chỉ khi đó là số kế tiếp: cách xa hơn nghĩa là còn ai khác đã sửa, và form kia phải tải lại.
 */
export function shareVersion(cache: QueryClient, version: number): void {
  for (const queryKey of [ME, AVAILABILITY]) {
    cache.setQueryData<{ version: number }>(queryKey, (old) => (old && old.version === version - 1 ? { ...old, version } : old));
  }
}

/** Hai bản chỉ khác nhau ở số phiên bản. */
export const sameBut = (a: { version: number }, b: { version: number }) => JSON.stringify({ ...a, version: 0 }) === JSON.stringify({ ...b, version: 0 });
