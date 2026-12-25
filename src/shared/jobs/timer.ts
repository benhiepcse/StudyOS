import { runAndLog } from "./runner";

// Next chạy lại instrumentation khi sửa code lúc dev; giữ ở globalThis để không có hai timer.
const store = globalThis as typeof globalThis & { studyosJobsTimer?: NodeJS.Timeout };

/** Cho máy local, nơi không có Cron gọi /api/internal/jobs: chạy job đến hạn mỗi 60 giây. */
export function startJobsTimer(): void {
  if (process.env.JOBS_TIMER !== "on" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (store.studyosJobsTimer) return;
  let busy = false;
  store.studyosJobsTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    await runAndLog();
    busy = false;
  }, 60_000);
  store.studyosJobsTimer.unref();
}
