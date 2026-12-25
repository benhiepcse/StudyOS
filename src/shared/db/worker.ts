import { pool, type Tx } from "./client";

/**
 * Chạy `fn` trong một transaction của `app_worker`, vai trò chỉ gọi được các hàm của tác vụ nền.
 * Không gắn với người dùng nào. Đừng chờ dịch vụ ngoài bên trong: việc đó giữ kết nối và khóa.
 */
export async function withWorker<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await pool("WORKER_DATABASE_URL", 2).begin("isolation level read committed", fn)) as T;
}
