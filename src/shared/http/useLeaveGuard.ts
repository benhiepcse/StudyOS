"use client";

import { useEffect } from "react";
import { hasLeft } from "./client";

let unsaved = 0;
/** Hỏi khi còn chữ chưa lưu. Dùng cho lệnh chuyển trang không đi qua một liên kết. */
export const mayLeave = () => !unsaved || window.confirm("Bạn có thay đổi chưa lưu. Rời trang này và bỏ các thay đổi đó?");

/** Hỏi trước khi rời trang bằng một liên kết, hay đóng hoặc tải lại trang, khi còn chữ chưa lưu. Nút Back trong ứng dụng thì không chặn được. */
export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    unsaved++;
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      // Mở ở tab khác, tải tệp hay nhảy trong trang thì trang này vẫn còn.
      if (!link?.href || link.target === "_blank" || link.hasAttribute("download") || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (link.pathname === location.pathname && link.search === location.search && link.origin === location.origin) return;
      if (mayLeave()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!hasLeft()) event.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      unsaved--;
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty]);
}
