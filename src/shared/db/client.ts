import postgres from "postgres";

export type Tx = postgres.TransactionSql;

// Next.js nạp lại module khi sửa code lúc dev; giữ pool ở globalThis để không mở thêm kết nối mỗi lần.
const store = globalThis as typeof globalThis & { studyosPools?: Map<string, postgres.Sql> };

/** Pool của một vai trò, theo tên biến môi trường chứa chuỗi kết nối. Chỉ cho `withActor` và `withWorker`. */
export function pool(variable: "DATABASE_URL" | "WORKER_DATABASE_URL", max: number): postgres.Sql {
  const pools = (store.studyosPools ??= new Map());
  let open = pools.get(variable);
  if (!open) {
    const url = process.env[variable];
    if (!url) throw new Error(`Thiếu ${variable}. Xem .env.example.`);
    open = postgres(url, {
      max,
      idle_timeout: 20,
      connect_timeout: 10,
      // Pooler kiểu transaction đổi kết nối giữa các transaction, nên không dùng prepared statement có tên.
      prepare: false,
      // bigint (`version`, `sync_rev`) về dạng số, đúng với hợp đồng API. Mặc định thư viện trả chuỗi.
      types: { bigint: { to: 20, from: [20], serialize: String, parse: Number } },
      // Không ghi nội dung: một lệnh `raise` có thể mang theo chữ người dùng nhập.
      onnotice: (n) => console.warn(`[db] ${n.severity} ${n.code}`),
    });
    pools.set(variable, open);
  }
  return open;
}

/**
 * Chạy `fn` trong một transaction gắn với `userId`; RLS chỉ cho thấy dữ liệu của người đó.
 * `userId` phải lấy từ phiên đăng nhập đã xác thực. Lỗi của `fn` làm rollback và được ném lại nguyên vẹn.
 * `snapshot`: mọi câu đọc trong `fn` thấy cùng một thời điểm, và không ghi được gì. Dùng khi một câu trả lời ghép từ
 * nhiều câu truy vấn; bình thường mỗi câu thấy dữ liệu mới nhất, nên các phần có thể lệch nhau.
 * Cột bigint về dạng số; giá trị vượt Number.MAX_SAFE_INTEGER sẽ mất chính xác.
 */
export async function withActor<T>(
  userId: string,
  fn: (tx: Tx) => Promise<T>,
  { snapshot = false }: { snapshot?: boolean } = {},
): Promise<T> {
  // Rỗng nghĩa là "không có người dùng": truy vấn sẽ âm thầm trả 0 hàng, nên chặn ngay ở đây.
  if (!userId) throw new Error("withActor cần userId.");
  // Ghi rõ mức cô lập vì khóa trong beginWrite (write.ts) dựa vào nó, không phụ thuộc mặc định của database.
  const mode = snapshot ? "isolation level repeatable read read only" : "isolation level read committed";
  return (await pool("DATABASE_URL", 10).begin(mode, async (tx) => {
    // `true`: chỉ có hiệu lực trong transaction này, không rò sang người dùng kế tiếp của kết nối.
    // Hai hạn sau giữ cho một câu bị kẹt không chiếm kết nối mãi: vài câu như vậy là cả app đứng.
    await tx`select set_config('app.actor_id', ${userId}, true), set_config('statement_timeout', '20s', true), set_config('lock_timeout', '8s', true)`;
    return fn(tx);
  })) as T;
}

/** Đóng mọi pool, để tiến trình test hoặc script thoát được. */
export async function closeDb(): Promise<void> {
  const open = [...(store.studyosPools?.values() ?? [])];
  store.studyosPools = undefined;
  await Promise.all(open.map((sql) => sql.end({ timeout: 5 })));
}
