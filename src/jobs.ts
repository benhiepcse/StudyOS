import { withWorker } from "@/shared/db/worker";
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

/** Việc lặp lại mỗi phút, không phải job trong hàng đợi. Chạy thừa hay hai tiến trình cùng chạy đều không được gây trùng. */
export const EVERY_MINUTE: Record<string, () => Promise<void>> = {
  send_reminders: async () => {
    // Đủ một lượt thì có thể còn nữa. Mỗi lượt một transaction, để không giữ khóa của ai lâu.
    for (let round = 0; round < REMINDER_ROUNDS; round++) {
      const [{ sent }] = await withWorker((tx) => tx<{ sent: number }[]>`select app.send_reminders() as sent`);
      if (sent < REMINDER_BATCH) return;
    }
  },
};
