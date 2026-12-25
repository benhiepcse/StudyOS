import { addDays, daysBetween, localParts, weekdayOf } from "@/shared/time/local";
import type { HubTaskDTO, MilestoneDTO, SprintDTO } from "./domain";

// Phần tính toán của Timeline, phụ thuộc và ngày dự kiến, không đụng tới React hay mạng. Mọi ngày theo múi giờ của người xem.

/** Hai ngày đầu và cuối, tính cả hai. */
export interface Span { from: string; to: string }
/** Khoảng dự kiến dài tối đa chừng này ngày, cùng số với server. */
export const MAX_PLANNED = 31;
export const lengthOf = ({ from, to }: Span) => daysBetween(from, to) + 1;

// Ngày dự kiến -------------------------------------------------------------------

type Moment = { date: string; time: string };
export interface Moments { start: Moment; end: Moment }
export type Plannable = Pick<HubTaskDTO, "plannedStartAt" | "plannedEndAt">;

export const momentsOf = ({ plannedStartAt, plannedEndAt }: Plannable, timezone: string): Moments | null =>
  plannedStartAt && plannedEndAt ? { start: localParts(plannedStartAt, timezone), end: localParts(plannedEndAt, timezone) } : null;

/** Kết thúc lúc nửa đêm là hết ngày hôm trước. */
export function plannedSpan(task: Plannable, timezone: string): Span | null {
  const moments = momentsOf(task, timezone);
  if (!moments) return null;
  const { start, end } = moments;
  return { from: start.date, to: end.time === "00:00" && end.date > start.date ? addDays(end.date, -1) : end.date };
}

/** Ngày mới cho một task. Giờ đang có được giữ nguyên; chưa có, hoặc không còn hợp lệ trong ngày mới, thì là trọn các ngày đó. */
export function momentsFor({ from, to }: Span, task: Plannable, timezone: string): Moments {
  const old = momentsOf(task, timezone);
  if (old) {
    const midnight = old.end.time === "00:00" && old.end.date > old.start.date;
    const start = { date: from, time: old.start.time }, end = { date: midnight ? addDays(to, 1) : to, time: old.end.time };
    if (`${end.date}T${end.time}` > `${start.date}T${start.time}`) return { start, end };
  }
  return { start: { date: from, time: "00:00" }, end: { date: to, time: "23:59" } };
}

export type Grip = "move" | "start" | "end";
/** Khoảng sau khi kéo đi `days` ngày. Kéo một đầu thì ít nhất còn một ngày, và không dài quá mức cho phép. */
export function dragged({ from, to }: Span, grip: Grip, days: number): Span {
  if (grip === "move") return { from: addDays(from, days), to: addDays(to, days) };
  const length = lengthOf({ from, to }), most = Math.max(MAX_PLANNED, length);
  const wanted = Math.min(Math.max(length + (grip === "end" ? days : -days), 1), most);
  return grip === "end" ? { from, to: addDays(from, wanted - 1) } : { from: addDays(to, 1 - wanted), to };
}

// Trục thời gian ------------------------------------------------------------------

export const weekFirst = (date: string, weekStart: number) => addDays(date, -((weekdayOf(date) - weekStart + 7) % 7));

/** Xa hơn chừng này so với hôm nay thì không vẽ, vì một ngày gõ nhầm sẽ kéo trục dài hàng chục năm. */
export const REACH_DAYS = 400;
const WEEKS_AT_LEAST = 16;
/** Khoảng mà trục phủ: mọi thứ cần vẽ, hôm nay, và chỗ trống hai bên để kéo ra. Bắt đầu và kết thúc trọn tuần. */
export function windowOf(spans: Span[], today: string, weekStart: number): Span {
  const first = addDays(today, -REACH_DAYS), last = addDays(today, REACH_DAYS);
  let from = today, to = today;
  for (const span of spans) {
    if (span.to < first || span.from > last) continue;
    if (span.from < from) from = span.from < first ? first : span.from;
    if (span.to > to) to = span.to > last ? last : span.to;
  }
  const start = weekFirst(addDays(from, -7), weekStart), weeks = Math.ceil((daysBetween(start, to) + 15) / 7);
  return { from: start, to: addDays(start, Math.max(weeks, WEEKS_AT_LEAST) * 7 - 1) };
}

/** Chỗ của một khoảng trên trục, tính bằng ngày từ đầu trục; phần nằm ngoài bị cắt. Null khi nằm ngoài hẳn. */
export function placeOf(span: Span, window: Span): { at: number; days: number } | null {
  if (span.to < window.from || span.from > window.to) return null;
  const at = Math.max(0, daysBetween(window.from, span.from)), end = Math.min(lengthOf(window), daysBetween(window.from, span.to) + 1);
  return { at, days: end - at };
}

/** Các tháng trên trục, mỗi tháng một nhãn. */
export function monthsOf(window: Span): Span[] {
  const months: Span[] = [];
  for (let from = window.from; from <= window.to;) {
    const next = `${addDays(`${from.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, to = addDays(next, -1);
    months.push({ from, to: to < window.to ? to : window.to });
    from = next;
  }
  return months;
}

/** Hàng cho từng khoảng, để những cái chồng lên nhau không nằm cùng hàng. Theo đúng thứ tự đưa vào. */
export function lanesOf(spans: { from: number; to: number }[]): number[] {
  const ends: number[] = [], lanes: number[] = Array(spans.length).fill(0);
  for (const { from, to, index } of spans.map((span, index) => ({ ...span, index })).sort((a, b) => a.from - b.from)) {
    const free = ends.findIndex((end) => end <= from), lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    lanes[index] = lane;
  }
  return lanes;
}

const OUT = 7, INTO = 10;
/** Đường gấp khúc từ cuối thanh được chờ tới đầu thanh đang chờ. Thanh sau bắt đầu quá sớm thì đường vòng qua khe giữa hai hàng. */
export function linkPath(from: { x: number; y: number }, to: { x: number; y: number }, rowHeight: number): string {
  const out = from.x + OUT, into = to.x - INTO;
  if (into >= out) return `M${from.x} ${from.y}H${out}V${to.y}H${to.x}`;
  return `M${from.x} ${from.y}H${out}V${from.y + (to.y > from.y ? rowHeight : -rowHeight) / 2}H${into}V${to.y}H${to.x}`;
}

// Danh sách theo tuần trên điện thoại ---------------------------------------------------

export interface PlannedTask { task: HubTaskDTO; span: Span }
export interface Week extends Span { sprints: SprintDTO[]; milestones: MilestoneDTO[]; tasks: PlannedTask[] }

const touches = (a: Span, b: Span) => a.from <= b.to && a.to >= b.from;
const ofSprint = ({ startOn, endOn }: SprintDTO): Span => ({ from: startOn, to: endOn });

/** Các tuần có việc, có mốc hoặc có Sprint bắt đầu. Task kéo qua nhiều tuần thì có mặt ở mọi tuần nó chạm vào. */
export function weeksOf(tasks: PlannedTask[], sprints: SprintDTO[], milestones: MilestoneDTO[], weekStart: number): Week[] {
  const starts = new Set([...milestones.map(({ dueOn }) => dueOn), ...sprints.map(({ startOn }) => startOn)].map((date) => weekFirst(date, weekStart)));
  for (const { span } of tasks) for (let from = weekFirst(span.from, weekStart); from <= span.to; from = addDays(from, 7)) starts.add(from);
  return [...starts].sort().map((from) => {
    const week = { from, to: addDays(from, 6) };
    return {
      ...week,
      sprints: sprints.filter((one) => touches(ofSprint(one), week)),
      milestones: milestones.filter(({ dueOn }) => dueOn >= week.from && dueOn <= week.to),
      tasks: tasks.filter(({ span }) => touches(span, week)),
    };
  });
}

// Phụ thuộc -----------------------------------------------------------------------

/** Các task mà task này đang chờ và chưa xong. */
export const openWaits = (task: HubTaskDTO, tasks: HubTaskDTO[]) => tasks.filter(({ id, status }) => status !== "done" && task.waitsFor.includes(id));
/** Đang làm trong khi việc phải chờ chưa xong: cảnh báo, không cấm. */
export const startedEarly = (task: HubTaskDTO, tasks: HubTaskDTO[]) => (task.status === "in_progress" || task.status === "review") && openWaits(task, tasks).length > 0;

/** Chuỗi chờ ngắn nhất từ `from` tới `to`, gồm cả hai. Null khi không có, hoặc khi nó đi qua một task trong thùng rác. */
export function waitPath(tasks: HubTaskDTO[], from: string, to: string): HubTaskDTO[] | null {
  const byId = new Map(tasks.map((task) => [task.id, task])), seen = new Set([from]);
  const paths = [[from]];
  for (const path of paths) { // danh sách dài thêm trong lúc duyệt, nên đây là tìm theo chiều rộng
    const last = path.at(-1)!;
    if (last === to) return path.map((id) => byId.get(id)!);
    for (const id of byId.get(last)?.waitsFor ?? []) if (!seen.has(id) && byId.has(id)) { seen.add(id); paths.push([...path, id]); }
  }
  return null;
}
/** Vì sao `task` không thể chờ `other`. */
export function loopText(tasks: HubTaskDTO[], task: string, other: string): string {
  const path = waitPath(tasks, other, task);
  const why = !path ? "Hai task này chờ nhau qua một task trong thùng rác."
    : path.length === 2 ? `“${path[0]!.title}” đang chờ chính task này.`
    : `“${path[0]!.title}” đang chờ ${path.slice(1, -1).map(({ title }) => `“${title}”`).join(", rồi ")}, và việc đó lại chờ task này.`;
  return `${why} Nếu hai bên chờ nhau thì không việc nào bắt đầu được. Hãy bỏ bớt một chỗ chờ trước.`;
}
