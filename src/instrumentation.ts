/**
 * Next gọi một lần khi server khởi động. Thiếu Temporal thì log báo rõ lý do ngay lúc đó và mọi yêu cầu đều hỏng,
 * thay vì server trông vẫn chạy tốt cho đến lần lưu ngày giờ đầu tiên.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (typeof Temporal === "undefined") {
      throw new Error(`StudyOS cần Node 26 trở lên vì dùng Temporal có sẵn. Đang chạy ${process.version}.`);
    }
    // Nạp ở đây chứ không ở đầu file: bản cho Edge của file này không có Postgres.
    const { startJobsTimer } = await import("@/shared/jobs/timer");
    startJobsTimer();
  }
}
