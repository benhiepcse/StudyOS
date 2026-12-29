import { after } from "next/server";
import { EVERY_MINUTE, JOBS } from "@/jobs";
import { withWorker } from "@/shared/db/worker";

/**
 * Một job có thể chạy hơn một lần (tiến trình chết sau khi làm xong nhưng chưa kịp báo), nên handler phải cho
 * cùng kết quả khi chạy lại.
 */
export type JobHandler = (payload: Record<string, string>) => Promise<void>;

const BATCH = 5;

/** Chạy tối đa 5 job đến hạn, lần lượt. Trả số job đã chạy, kể cả job lỗi. */
export async function runDueJobs(): Promise<number> {
  let ran = 0;
  // Nhận từng job một, để job sau có đủ 5 phút dù job trước chạy lâu.
  while (ran < BATCH && (await runOne())) ran++;
  return ran;
}

async function runOne(): Promise<boolean> {
  const [job] = await withWorker((tx) => tx<{ id: string; job_type: string; payload: Record<string, string>; attempt: number }[]>`
    select id, job_type, payload, attempt from app.claim_jobs(1, ${Object.keys(JOBS)})`);
  if (!job) return false;

  let failure: string | null = null;
  try {
    await JOBS[job.job_type](job.payload);
  } catch (error) {
    failure = codeOf(error);
  }
  if (failure) console.error(`[jobs] ${job.job_type} ${failure}`);
  await withWorker((tx) => tx`select app.finish_job(${job.id}, ${job.attempt}, ${failure === null}, ${failure})`);
  return true;
}

/**
 * Mọi việc trong EVERY_MINUTE, không bao giờ ném lỗi: một việc hỏng không chặn việc khác, và nhịp sau nó chạy lại. Không gọi từ
 * `kickJobs`, để số lần chạy chỉ theo nhịp mỗi phút chứ không theo số lệnh ghi.
 */
export async function runEveryMinute(): Promise<void> {
  for (const [name, run] of Object.entries(EVERY_MINUTE)) {
    await run().catch((error) => console.error(`[jobs] ${name} ${codeOf(error)}`));
  }
}

/** Một nhịp của Cron. Lời nhắc đi trước hàng đợi, để một job bị treo không chặn chúng. */
export async function runMinute(): Promise<number> {
  await runEveryMinute();
  return runDueJobs();
}

/** Như `runDueJobs` nhưng không bao giờ ném lỗi, cho những nơi không có ai nhận lỗi. */
export async function runAndLog(): Promise<void> {
  try {
    await runDueJobs();
  } catch (error) {
    console.error(`[jobs] ${codeOf(error)}`);
  }
}

/** Gọi sau khi lệnh ghi có thêm job đã lưu xong: job chạy sau khi câu trả lời được gửi đi. */
export function kickJobs(): void {
  try {
    after(runAndLog);
  } catch {
    // Không ở trong một yêu cầu của Next (test, script). Job vẫn nằm trong database, timer hoặc Cron sẽ chạy nó.
  }
}

/** Chỉ lấy mã hoặc tên lỗi. `message` có thể chứa nội dung của người dùng. */
function codeOf(error: unknown): string {
  if (!(error instanceof Error)) return "UNKNOWN";
  const code = "code" in error ? String(error.code) : "";
  return [code, error.name].find((text) => /^\w{1,64}$/.test(text)) ?? "UNKNOWN";
}
