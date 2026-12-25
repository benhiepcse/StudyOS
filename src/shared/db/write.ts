import { ApiError } from "@/shared/http/errors";
import type { Tx } from "./client";

declare const locked: unique symbol;
/** Transaction đã qua `beginWrite`. Hàm chỉ đúng khi đang giữ khóa thì nhận kiểu này thay cho `Tx`. */
export type WriteTx = Tx & { readonly [locked]: true };

/**
 * Câu đầu tiên của mọi lệnh ghi vào dữ liệu CỦA RIÊNG MỘT NGƯỜI: tăng số phiên bản để thiết bị khác tải lại.
 * `plan` là true khi lệnh làm thay đổi lịch. Lệnh hỏng thì số cũng được hoàn tác.
 *
 * Câu này khóa dòng `user_state` của người dùng đến hết transaction, nên các lệnh ghi của một người chạy
 * lần lượt: điều đã kiểm tra sau câu này vẫn đúng khi ghi. Điều đó cần READ COMMITTED (`withActor` đặt sẵn),
 * để câu truy vấn sau khi chờ khóa thấy được những gì lệnh trước vừa ghi.
 *
 * Khi phải đọc dòng cũ mới biết `plan`, được đọc trước câu này, với điều kiện câu UPDATE sau đó so `version`.
 *
 * KHÔNG dùng cho dữ liệu nhóm. Ở đó khóa dòng dùng chung trước, theo thứ tự hub → vote → task (SDD mục 13),
 * và chỉ tăng số của mọi người liên quan ở cuối cùng, theo UUID tăng dần, bằng một hàm mà task về Hub sẽ thêm.
 * Khóa `user_state` trước như ở đây sẽ gây deadlock.
 *
 * Trình biên dịch chỉ nhắc khi lệnh ghi dùng hàm cần `WriteTx`; một câu INSERT đơn lẻ vẫn quên được. Vì vậy mỗi
 * module phải có test đo `sync_rev` và `plan_rev` trước và sau từng route ghi, như trong academic.test.ts.
 *
 * Đừng dùng `updated_at` để xếp thứ tự thay đổi: `now()` là lúc transaction bắt đầu, nên lệnh phải chờ khóa
 * có thể mang giờ sớm hơn lệnh đã ghi trước nó, và đồng hồ máy chủ cũng có lúc lùi. Dùng `version` hoặc `sync_rev`.
 */
export async function beginWrite(tx: Tx, { plan }: { plan: boolean }): Promise<WriteTx> {
  await tx`select app.bump_revision(${plan})`;
  return tx as WriteTx;
}

/**
 * Lỗi khi `UPDATE … where id = … and version = …` không trúng dòng nào. Dòng của người khác bị RLS che,
 * nên giống hệt dòng không tồn tại. Chỉ cần `Tx`: lệnh ghi dữ liệu nhóm cũng dùng, mà nó không qua `beginWrite`.
 */
export async function staleOrMissing(tx: Tx, table: string, id: string): Promise<ApiError> {
  const [row] = await tx`select 1 from ${tx(`app.${table}`)} where id = ${id} and deleted_at is null`;
  return row ? new ApiError("VERSION_CONFLICT", 409) : new ApiError("NOT_FOUND", 404);
}
