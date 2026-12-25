/** Chờ chừng này trước khi tải lại, để các tín hiệu đến sát nhau dùng chung một lần tải. */
export const GATHER_MS = 120;

/**
 * Gộp các lần tải lại của cùng một thứ. Mỗi lúc chỉ một yêu cầu chạy; ai gọi trong lúc đó nhận chung lần kế tiếp, nên bản
 * nhận được luôn được đọc SAU lúc gọi, và bản cũ không bao giờ tới sau bản mới.
 */
export function gathered<T>(load: (key: string) => Promise<T>, wait = GATHER_MS): (key: string) => Promise<T> {
  const lanes = new Map<string, { running?: Promise<unknown>; next?: Promise<T> }>();
  return (key) => {
    const lane = lanes.get(key) ?? {};
    // Lần đầu thì không có gì để gộp, nên không bắt người dùng chờ thêm.
    const pause = lanes.has(key) ? wait : 0;
    lanes.set(key, lane);
    return (lane.next ??= (async () => {
      await Promise.all([lane.running, new Promise((done) => setTimeout(done, pause))]);
      const loading = load(key);
      lane.running = loading.catch(() => {});
      lane.next = undefined;
      return loading;
    })());
  };
}
