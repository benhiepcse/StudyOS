import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startJobsTimer } from "@/shared/jobs/timer";

const { run, remind } = vi.hoisted(() => ({ run: vi.fn<() => Promise<void>>(), remind: vi.fn<() => Promise<void>>() }));
vi.mock("@/shared/jobs/runner", () => ({ runAndLog: run, runEveryMinute: remind }));

const store = globalThis as typeof globalThis & { studyosJobsTimer?: unknown };
beforeEach(() => {
  vi.useFakeTimers();
  run.mockReset().mockResolvedValue();
  remind.mockReset().mockResolvedValue();
  vi.stubEnv("JOBS_TIMER", "on");
  vi.stubEnv("NEXT_PHASE", undefined);
});
afterEach(() => {
  delete store.studyosJobsTimer;
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("chạy mỗi 60 giây; Next nạp lại module cũng chỉ có một timer", async () => {
  startJobsTimer();
  startJobsTimer();
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(180_000);
  expect(run).toHaveBeenCalledTimes(3);
  expect(remind).toHaveBeenCalledTimes(3);
  expect(remind.mock.invocationCallOrder[0]).toBeLessThan(run.mock.invocationCallOrder[0]!);
});

it("lượt trước chưa xong thì bỏ qua lượt này", async () => {
  let finish = () => {};
  run.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  startJobsTimer();
  await vi.advanceTimersByTimeAsync(180_000);
  expect(run).toHaveBeenCalledTimes(1);
  finish();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(run).toHaveBeenCalledTimes(2);
});

it("job bị treo mãi thì lời nhắc vẫn chạy mỗi phút", async () => {
  run.mockImplementation(() => new Promise(() => {}));
  startJobsTimer();
  await vi.advanceTimersByTimeAsync(300_000);
  expect([run.mock.calls.length, remind.mock.calls.length]).toEqual([1, 5]);
});

it("không giữ tiến trình sống", () => {
  startJobsTimer();
  expect((store.studyosJobsTimer as NodeJS.Timeout).hasRef()).toBe(false);
});

it.each([["JOBS_TIMER", undefined], ["JOBS_TIMER", "off"], ["NEXT_PHASE", "phase-production-build"]])("%s=%s → không chạy", (name, value) => {
  vi.stubEnv(name, value);
  startJobsTimer();
  expect(vi.getTimerCount()).toBe(0);
});
