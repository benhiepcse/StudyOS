import { createClient } from "@supabase/supabase-js";

/** Kho file riêng tư "hub-files", chỉ server được dùng khóa quản trị. Trình duyệt chỉ nhận địa chỉ có chữ ký, cho đúng một file. */
function bucket() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SECRET_KEY. Xem .env.example.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from("hub-files");
}

/** Địa chỉ để trình duyệt gửi file lên, dùng một lần. `null` khi file đã nằm trong kho rồi. */
export async function uploadUrl(object: string): Promise<string | null> {
  const { data, error } = await bucket().createSignedUploadUrl(object);
  if (!error) return data.signedUrl;
  if ((await bucket().exists(object)).data) return null;
  throw error;
}

/** Địa chỉ tải về trong một phút. Luôn là file tải về với tên `name`, không mở trong trang. */
export async function downloadUrl(object: string, name?: string): Promise<string> {
  const { data, error } = await bucket().createSignedUrl(object, 60, name ? { download: name } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

/** Đầu và cuối của một file trong kho cùng dung lượng thật của nó, mà không tải cả file. `null` khi chưa có file. */
export async function peek(object: string): Promise<{ size: number; head: Buffer; tail: Buffer } | null> {
  const { data } = await bucket().createSignedUrl(object, 60);
  if (!data) return null;
  const read = async (range: string) => {
    const response = await fetch(data.signedUrl, { headers: { Range: `bytes=${range}` }, cache: "no-store" });
    if (!response.ok) return null;
    const total = Number(response.headers.get("content-range")?.split("/")[1] ?? response.headers.get("content-length"));
    return { total, bytes: Buffer.from(await response.arrayBuffer()) };
  };
  const head = await read("0-65535");
  if (!head) return null;
  const tail = head.total > head.bytes.length ? await read("-262144") : head;
  return tail && { size: head.total, head: head.bytes, tail: tail.bytes };
}

export async function removeObjects(objects: string[]): Promise<void> {
  const { error } = await bucket().remove(objects);
  if (error) throw error;
}
