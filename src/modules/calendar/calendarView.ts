// Màn hình Lịch: khoảng ngày của từng cách xem, bộ lọc, và nội dung gửi lên khi kéo. Hàm thuần, chạy ở trình duyệt.
import { addDays, addMonths, localParts, monthWeeks, parseDate, showDate, WEEKDAY_NAMES, weekdayOf } from "@/shared/time/local";
import { CALENDAR_KINDS, type CalendarItem, type CalendarKind, type Interval, type UnscheduledItem } from "./domain";
import { readWhen, type When } from "./eventForm";
import type { Scope } from "./ui/SeriesForm";

export const VIEWS = ["day", "week", "month", "agenda"] as const;
export type View = (typeof VIEWS)[number];
/** Bốn tuần: /calendar cho tới 90 ngày, nhưng /time-blocks chỉ 42. */
export const AGENDA_DAYS = 28;

export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
const weekOf = (date: string, weekStart: number) => addDays(date, -((weekdayOf(date) - weekStart + 7) % 7));

/** Ngày đầu và ngày cuối đang hiện, tính cả hai. */
export function viewRange(view: View, date: string, weekStart: number): { from: string; to: string } {
  if (view === "day") return { from: date, to: date };
  if (view === "agenda") return { from: date, to: addDays(date, AGENDA_DAYS - 1) };
  if (view === "month") {
    const weeks = monthWeeks(date, weekStart);
    return { from: weeks[0]![0]!, to: weeks[5]![6]! };
  }
  const from = weekOf(date, weekStart);
  return { from, to: addDays(from, 6) };
}

export const step = (view: View, date: string, by: 1 | -1) =>
  view === "month" ? addMonths(date, by) : addDays(date, by * { day: 1, week: 7, agenda: AGENDA_DAYS }[view]);

export function viewTitle(view: View, date: string, weekStart: number): string {
  if (view === "day") return `${WEEKDAY_NAMES[weekdayOf(date)]}, ${showDate(date)}`;
  if (view === "month") return `Tháng ${Number(date.slice(5, 7))}, ${date.slice(0, 4)}`;
  const { from, to } = viewRange(view, date, weekStart);
  return `${from.slice(0, 4) === to.slice(0, 4) ? showDate(from).slice(0, 5) : showDate(from)} – ${showDate(to)}`;
}

/** Phần nằm trong địa chỉ trang, để quay lại từ một task thì lịch vẫn như cũ. Không chọn loại hay môn nào là hiện tất cả. */
export interface ViewState { view: View | null; day: string | null; kinds: CalendarKind[]; subjects: string[] }

export function readView(query: { get: (name: string) => string | null }): ViewState {
  const list = (name: string) => (query.get(name) ?? "").split(",").filter(Boolean);
  const view = query.get("view"), day = query.get("day") ?? "";
  return {
    view: VIEWS.find((name) => name === view) ?? null,
    day: /^\d{4}-\d{2}-\d{2}$/.test(day) && parseDate(showDate(day)) ? day : null,
    kinds: CALENDAR_KINDS.filter((kind) => list("kinds").includes(kind)), subjects: list("subjects"),
  };
}
export const viewQuery = ({ view, day, kinds, subjects }: ViewState) =>
  Object.entries({ view, day, kinds: kinds.join(), subjects: subjects.join() }).flatMap(([name, value]) => (value ? [`${name}=${value}`] : [])).join("&");

export const filtered = (items: CalendarItem[], kinds: CalendarKind[], subjects: string[]) =>
  items.filter(({ kind, subjectId }) => (!kinds.length || kinds.includes(kind)) && (!subjects.length || (subjectId !== null && subjects.includes(subjectId))));

/** Sự kiện mới ở ô vừa bấm: một giờ. */
export function hourFrom(date: string, time: string): When {
  const end = new Date(Date.parse(`${date}T${time}:00Z`) + 3_600_000).toISOString(), endDate = end.slice(0, 10);
  return { start: { date, time }, end: { date: endDate === date ? "" : endDate, time: end.slice(11, 16) } };
}

/** Độ dài của phiên khi kéo một task vào lịch: phần còn phải làm, từ 30 phút đến 3 giờ, chẵn 15 phút. Không biết thì một giờ. */
export function sessionMinutes({ remainingMin, estimatedMin }: Pick<UnscheduledItem, "remainingMin" | "estimatedMin">): number {
  const left = remainingMin ?? estimatedMin;
  return left === null ? 60 : Math.min(180, Math.max(30, Math.ceil(left / 15) * 15));
}

/** Hình của một task đang được kéo vào lịch, hoặc phiên vừa thả mà server chưa trả lời. */
export const draftSession = ({ source, id, title, subjectId, color, hub }: UnscheduledItem, { startAt, endAt }: Interval = { startAt: "", endAt: "" }): CalendarItem => ({
  key: `new:${id}`, kind: "block", source: "block", sourceId: "", version: 0, title, startAt, endAt, subjectId, color, location: null, locked: false, moved: false,
  conflict: null, completed: false, taskId: source === "task" ? id : null, hubTaskId: source === "hub_task" ? id : null, hub, originalDate: null, timezone: null, studyPlanId: null, studyKind: null,
});

/** Giờ mới của một mục, đúng dạng mà nơi sửa nó nhận. Buổi học tính theo múi giờ của lịch lặp. */
export function moveBody(item: CalendarItem, to: Interval, scope: Scope, timezone: string) {
  const zone = item.timezone ?? timezone, start = localParts(to.startAt, zone), end = localParts(to.endAt, zone);
  if (item.source !== "series") return { start, end };
  if (scope === "one") return { scope, occurrenceDate: item.originalDate, patch: { start, end } };
  const patch = { weekday: weekdayOf(start.date), localStart: start.time, localEnd: end.time };
  return scope === "all" ? { scope, patch } : { scope, occurrenceDate: item.originalDate, patch };
}

/** Lịch lặp chỉ có thứ và giờ trong một ngày, nên không theo được buổi sang tuần khác hay qua nửa đêm. */
export function onlyThisOne(item: CalendarItem, to: Interval, weekStart: number): boolean {
  const { start, end } = readWhen(to, item.timezone!);
  return end.date !== "" || weekOf(start.date, weekStart) !== weekOf(item.originalDate!, weekStart);
}
