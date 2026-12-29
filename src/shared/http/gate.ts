import { ApiError } from "./errors";

type Waiting = { cost: number; start: () => void };

/**
 * Giới hạn việc chạy cùng lúc trong tiến trình này. Mỗi việc chiếm `cost` trong `size`; hết chỗ thì xếp hàng theo thứ tự đến.
 * Hàng đã có `queue` việc, hoặc chờ quá `waitMs`, thì trả 503 ngay: lúc quá đông, từ chối bớt vài yêu cầu còn hơn để mọi
 * người cùng chờ cho tới khi máy chủ hết bộ nhớ.
 */
export function gate(size: number, queue: number, waitMs: number) {
  let used = 0;
  const line: Waiting[] = [];
  const next = () => {
    while (line.length && used + line[0]!.cost <= size) line.shift()!.start();
  };
  return async function run<T>(asked: number, work: () => Promise<T>): Promise<T> {
    const cost = Math.min(asked, size);
    if (line.length || used + cost > size) {
      if (line.length >= queue) throw new ApiError("BUSY", 503);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          line.splice(line.indexOf(one), 1);
          reject(new ApiError("BUSY", 503));
          next(); // việc nhỏ hơn đứng sau có thể vừa chỗ
        }, waitMs);
        const one: Waiting = { cost, start: () => { clearTimeout(timer); used += cost; resolve(); } };
        line.push(one);
      });
    } else used += cost;
    try {
      return await work();
    } finally {
      used -= cost;
      next();
    }
  };
}
