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
