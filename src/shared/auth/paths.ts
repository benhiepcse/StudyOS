const HOME = "/today";
const AUTH_PAGES = ["/sign-in", "/recover", "/reset"];

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** Trang mở được khi chưa đăng nhập. Mọi trang khác mặc định cần đăng nhập. */
export function isPublicPath(path: string): boolean {
  // /ui-playground tự trả 404 ở production.
  return [...AUTH_PAGES, "/auth/callback", "/ui-playground"].some((base) => within(path, base));
}

/**
 * Trang quay lại sau khi đăng nhập. Chỉ nhận đường dẫn trong app; mọi giá trị khác, kể cả trang đăng nhập
 * và API, thành trang mặc định.
 */
export function safeNext(value: unknown): string {
  // Trình duyệt coi "\" như "/" và bỏ qua ký tự điều khiển, nên "/\host" và "/<tab>/host" đều ra ngoài app.
  if (typeof value !== "string" || !value.startsWith("/") || /[\\\u0000-\u001f\u007f]/.test(value)) return HOME;
  const base = "http://app.invalid";
  if (!URL.canParse(value, base)) return HOME;
  const url = new URL(value, base);
  if (url.origin !== base) return HOME;

  // Máy chủ trung gian có thể giải mã đường dẫn, nên kiểm tra cả bản đã giải mã, đến khi không còn gì để giải.
  let path = url.pathname;
  try {
    for (let next = decodeURIComponent(path); next !== path; next = decodeURIComponent(path)) path = next;
  } catch {
    return HOME;
  }
  if (path.includes("//") || /[\\\u0000-\u001f\u007f]/.test(path)) return HOME;
  path = new URL(path, base).pathname;
  if ([...AUTH_PAGES, "/auth", "/api"].some((page) => within(path, page))) return HOME;
  return url.pathname + url.search + url.hash;
}

/** Địa chỉ trang đăng nhập. `next` phải là đường dẫn của app hoặc đã qua `safeNext`. */
export function signInPath(next: string): string {
  return `/sign-in?${new URLSearchParams({ next })}`;
}
