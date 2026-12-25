"use client";

import { useRef } from "react";

/**
 * Khóa idempotency cho một lần định lưu. `keyFor(nội dung)` trả cùng một khóa chừng nào nội dung chưa đổi, nên bấm Lưu
 * lại sau khi mất mạng không tạo bản ghi thứ hai. Gọi `saved()` khi đã lưu xong: lần sau là một lần lưu mới.
 */
export function useSaveKey() {
  const last = useRef<{ content: string; key: string } | null>(null);
  return {
    keyFor(content: unknown): string {
      const text = JSON.stringify(content);
      if (last.current?.content !== text) last.current = { content: text, key: crypto.randomUUID() };
      return last.current.key;
    },
    saved() {
      last.current = null;
    },
  };
}
