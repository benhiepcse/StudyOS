import type { BurndownDayDTO, SprintDTO } from "./domain";

// Phần tính toán của Thống kê, không đụng tới React hay mạng.

/** Các vạch của trục, từ 0 tới một số tròn không nhỏ hơn `max`: tối đa 5 khoảng, và luôn là số nguyên vì đếm việc. */
export function ticksFor(max: number): number[] {
  let step = 1;
  for (let i = 0; max / step > 5; i++) step = [2, 5, 10][i % 3]! * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}

/** Chỗ của ngày thứ `index` trên trục ngang, theo phần trăm. */
export const xOf = (index: number, count: number) => (count < 2 ? 50 : (index / (count - 1)) * 100);
const round = (value: number) => Math.round(value * 1000) / 1000;

/** Đường nối các số trong khung 100 × 100. Null để lại chỗ trống, không phải số 0; số đứng một mình thành một chấm. */
export function linePath(values: (number | null)[], top: number): string {
  let path = "";
  values.forEach((value, i) => {
    if (value === null) return;
    const joined = i > 0 && values[i - 1] !== null, alone = !joined && (values[i + 1] ?? null) === null;
    path += `${joined ? "L" : "M"}${round(xOf(i, values.length))} ${round(100 - (value / top) * 100)}${alone ? "h0" : ""}`;
  });
  return path;
}

/** Các ngày có nhãn trên trục: ngày đầu, ngày cuối của Sprint, ngày cuối cùng, và vài ngày cách đều không chen vào chúng. */
export function dayLabels(dates: string[], endOn: string, most = 5): number[] {
  const last = dates.length - 1, step = Math.max(1, Math.ceil(last / most));
  const shown = new Set([0]), end = dates.indexOf(endOn);
  const clear = (index: number) => [...shown].every((other) => Math.abs(other - index) >= step);
  if (end > 0) shown.add(end);
  if (clear(last)) shown.add(last);
  for (let i = step; i < last; i += step) if (clear(i)) shown.add(i);
  return [...shown].sort((a, b) => a - b);
}

export type Measure = "tasks" | "points";
/** Số còn lại và đường lý tưởng của từng ngày. */
export const seriesOf = (days: BurndownDayDTO[], measure: Measure) => ({
  left: days.map(({ actual }) => (measure === "tasks" ? actual?.remaining : actual?.points?.remaining) ?? null),
  ideal: days.map(({ ideal }) => ideal?.[measure] ?? null),
});
export const hasPoints = (days: BurndownDayDTO[]) => days.some(({ actual }) => actual?.points);

/** Vì sao chưa vẽ được biểu đồ; null khi vẽ được. */
export function burndownGap(sprint: SprintDTO, days: BurndownDayDTO[] | null, today: string): string | null {
  if (!days) return "Sprint này chưa bắt đầu. Bấm Bắt đầu ở Kế hoạch thì số liệu mới được ghi.";
  if (days.every(({ actual }) => !actual)) return today < sprint.startOn ? "Chưa tới ngày đầu của Sprint." : "Chưa có số nào trong các ngày của Sprint này.";
  if (days.every(({ actual }) => !actual?.total)) return "Sprint này chưa có task nào. Đưa việc vào Sprint ở Kế hoạch.";
  if (days.filter(({ actual }) => actual).length < 2 && days.filter(({ ideal }) => ideal).length < 2) return "Mới có số của một ngày, chưa đủ để vẽ thành đường.";
  return null;
}

/** Các Sprint có số liệu: đang chạy trước, rồi Sprint đã xong, mới kết thúc trước. */
export const measuredSprints = (sprints: SprintDTO[]) => [
  ...sprints.filter(({ state }) => state === "active"),
  ...sprints.filter(({ state }) => state === "completed").sort((a, b) => (a.completedAt! > b.completedAt! ? -1 : 1)),
];
/** Sprint đang xem: cái được chọn, còn không thì đang chạy, còn không thì kết thúc gần nhất. */
export const chosenSprint = (sprints: SprintDTO[], asked: string | null) => { const list = measuredSprints(sprints); return list.find(({ id }) => id === asked) ?? list[0]; };
