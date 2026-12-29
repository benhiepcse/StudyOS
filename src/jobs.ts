import { withWorker } from "@/shared/db/worker";
import { removeObjects } from "@/shared/storage";
import type { JobHandler } from "@/shared/jobs/runner";

/**
 * Mọi loại job của app. Timer, Cron và các route cùng đọc danh sách này, nên nơi nào cũng chạy được mọi loại.
 * Viết `loại: (payload) => hàm(payload)`, đừng gán thẳng hàm: module nghiệp vụ gọi `kickJobs`, mà nó lại nạp file này,
 * nên lúc file chạy hàm có thể chưa sẵn sàng.
 */
export const JOBS: Record<string, JobHandler> = {
  close_vote: ({ voteId }) => withWorker(async (tx) => void (await tx`select app.close_vote(${voteId})`)),
  purge_hub_task: ({ taskId }) => withWorker(async (tx) => void (await tx`select app.purge_hub_task(${taskId})`)),
  purge_hub: ({ hubId }) => withWorker(async (tx) => void (await tx`select app.purge_hub(${hubId})`)),
};

/** Trùng giới hạn trong app.reminder_batch (0015_focus.sql). */
const REMINDER_BATCH = 500;
const REMINDER_ROUNDS = 20;

/** Trùng giới hạn trong app.send_day_ends (0018_day_end.sql). */
const DAY_END_BATCH = 500;

const PURGE_BATCH = 500;
const PURGE_ROUNDS = 4;

/** Việc lặp lại mỗi phút, không phải job trong hàng đợi. Chạy thừa hay hai tiến trình cùng chạy đều không được gây trùng. */
export const EVERY_MINUTE: Record<string, () => Promise<void>> = {
  send_reminders: async () => {
    // Đủ một lượt thì có thể còn nữa. Mỗi lượt một transaction, để không giữ khóa của ai lâu.
    for (let round = 0; round < REMINDER_ROUNDS; round++) {
      const [{ sent }] = await withWorker((tx) => tx<{ sent: number }[]>`select app.send_reminders() as sent`);
      if (sent < REMINDER_BATCH) return;
    }
  },
  // Ghi chú trong "Đã xóa gần đây" quá 30 ngày. Còn nữa thì phút sau xóa tiếp.
  purge_notes: async () => void (await withWorker((tx) => tx`select app.purge_notes(${PURGE_BATCH})`)),
  // Thông báo cuối ngày.
  send_day_ends: async () => {
    for (let round = 0; round < REMINDER_ROUNDS; round++) {
      const [{ sent }] = await withWorker((tx) => tx<{ sent: number }[]>`select app.send_day_ends() as sent`);
      if (sent < DAY_END_BATCH) return;
    }
  },
  // File đã xóa, và file gửi dở quá 2 giờ, được xóa khỏi kho.
  purge_uploads: async () => {
    const due = await withWorker((tx) => tx<{ object: string }[]>`select app.due_uploads(100) as object`);
    if (!due.length) return;
    const objects = due.map(({ object }) => object);
    await removeObjects(objects); // hỏng thì dòng còn đó, phút sau thử lại
    await withWorker((tx) => tx`select app.forget_uploads(${objects}::uuid[])`);
  },
  // Ít lượt mỗi phút: chậm vài phút cũng không sao, còn lời nhắc của phút sau thì không được chờ.
  purge_idempotency_keys: async () => {
    for (let round = 0; round < PURGE_ROUNDS; round++) {
      const [{ purged }] = await withWorker((tx) => tx<{ purged: number }[]>`select app.purge_idempotency_keys(${PURGE_BATCH}) as purged`);
      if (purged < PURGE_BATCH) return;
    }
  },
};
