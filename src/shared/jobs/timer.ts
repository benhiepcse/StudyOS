import { runAndLog, runEveryMinute } from "./runner";

// Next chạy lại instrumentation khi sửa code lúc dev; giữ ở globalThis để không có hai timer.
const store = globalThis as typeof globalThis & { studyosJobsTimer?: NodeJS.Timeout };

function skipWhileBusy(run: () => Promise<void>): () => Promise<void> {
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    await run();
    busy = false;
  };
}

/** Cho máy local, nơi không có Cron gọi /api/internal/jobs: một nhịp mỗi 60 giây. */
export function startJobsTimer(): void {
  if (process.env.JOBS_TIMER !== "on" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (store.studyosJobsTimer) return;
  // Mỗi việc có cờ bận riêng: một job bị treo qua nhiều nhịp không được làm lời nhắc đứng lại theo.
  const [remind, jobs] = [skipWhileBusy(runEveryMinute), skipWhileBusy(runAndLog)];
  store.studyosJobsTimer = setInterval(() => {
    void remind();
    void jobs();
  }, 60_000);
  store.studyosJobsTimer.unref();
}
