import type { ActivityDTO } from "@/modules/hubs/domain";

// Chữ và địa chỉ trong khung task, không đụng tới React hay mạng.

/** Địa chỉ gõ tay thường thiếu "https://". Địa chỉ có giao thức khác, như `javascript:`, được giữ nguyên để bị từ chối. */
export function fullUrl(typed: string): string {
  const text = typed.trim();
  // "maychu:3000" là một máy và một cổng, không phải giao thức.
  return !text || /^[a-z][a-z0-9+-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
}

export function linkProblems({ url, title }: { url: string; title: string }) {
  const full = fullUrl(url), ok = URL.canParse(full) && ["https:", "http:"].includes(new URL(full).protocol);
  return {
    url: !full ? "Dán địa chỉ của link." : ok ? undefined : "Địa chỉ này chưa đúng. Ví dụ: https://drive.google.com/…",
    title: title.trim() ? undefined : "Nhập tên link.",
  };
}

/** Nơi link thật sự dẫn tới. Tên của link do người khác đặt nên có thể nói một nơi khác; chữ đứng trước "@" không phải là máy chủ. */
export const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url);

/** Nhật ký của task khi đã đứng trong chính task đó: bình luận hiện ngay bên trên, và tên task không cần nhắc lại. */
export const ownHistory = (history: ActivityDTO[]): ActivityDTO[] =>
  history.filter(({ action }) => !action.startsWith("comment_")).map(({ diff: { label: _, ...diff }, ...line }) => ({ ...line, diff }));
