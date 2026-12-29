import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gate } from "@/shared/http/gate";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const flush = () => vi.advanceTimersByTimeAsync(0);

it("chạy tối đa `size`, còn lại theo thứ tự; việc hỏng vẫn trả chỗ", async () => {
  const run = gate(2, 10, 1000), ends: (() => void)[] = [], started: number[] = [];
  const all = [0, 1, 2, 3].map((n) => run(1, () => new Promise<number>((done, fail) => { started.push(n); ends[n] = () => (n === 0 ? fail(new Error("x")) : done(n)); })).catch(() => "hỏng"));
  await flush();
  expect(started).toEqual([0, 1]);
  ends[0]!();
  await flush();
  expect(started).toEqual([0, 1, 2]);
  ends[1]!(); ends[2]!();
  await flush();
  ends[3]!();
  expect(await Promise.all(all)).toEqual(["hỏng", 1, 2, 3]);
});

it("hàng đầy hoặc chờ quá lâu thì báo bận; chỗ của người đã bỏ đi không bị giữ", async () => {
  const run = gate(10, 2, 1000);
  let end = () => {};
  const first = run(8, () => new Promise<void>((done) => { end = done; }));
  const big = run(5, async () => "lớn").catch((error) => error.code), small = run(2, async () => "nhỏ").catch((error) => error.code);
  await expect(run(1, async () => 1)).rejects.toMatchObject({ code: "BUSY", status: 503 });
  await vi.advanceTimersByTimeAsync(999);
  end();
  expect(await Promise.all([first, big, small])).toEqual([undefined, "lớn", "nhỏ"]);
  void run(9, () => new Promise<void>((done) => { end = done; }));
  const late = [run(5, async () => 1), run(1, async () => 2)].map((one) => one.catch((error) => error.code));
  await vi.advanceTimersByTimeAsync(1000);
  expect(await Promise.all(late)).toEqual(["BUSY", 2]);
  end();
  await flush();
  // Lớn hơn cả cổng thì chạy một mình, không chờ mãi.
  expect(await run(99, async () => 3)).toBe(3);
});
