import { addDays, localParts, showDate, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import type { Clash, EventDTO, EventKind } from "./domain";
import type { Rule, Series, SeriesException } from "./series";

// Hàm thuần của form sự kiện, form thời khóa biểu và form sửa lịch lặp. Chỉ lấy KIỂU từ series.ts: hàm ở đó cần Temporal,
// mà Safari chưa có.

/** "Không thuộc môn nào": Select không nhận giá trị rỗng. */
export const NONE = "none";
type Problems = Record<string, string | undefined>;

/** "T2, 28/12/2026" */
export const fullDay = (date: string) => `${WEEKDAYS[weekdayOf(date)]}, ${showDate(date)}`;

// Bắt đầu và kết thúc --------------------------------------------------------------

export interface Moment { date: string; time: string }
/** `end.date` rỗng nghĩa là kết thúc trong cùng ngày, nên đổi ngày là dời cả buổi. */
export interface When { start: Moment; end: Moment }

export function readWhen({ startAt, endAt }: { startAt: string; endAt: string }, timezone: string): When {
  const start = localParts(startAt, timezone), end = localParts(endAt, timezone);
  return { start, end: end.date === start.date ? { date: "", time: end.time } : end };
}

/** Bắt đầu và kết thúc luôn đi cùng nhau: đổi ngày bắt đầu cũng đổi ngày kết thúc để trống. */
export const whenInput = ({ start, end }: When) => ({ start, end: { date: end.date || start.date, time: end.time } });

export function whenProblems({ start, end }: When): Problems {
  const found: Problems = {
    "start.date": start.date ? dateProblem(start.date) : "Chọn ngày.",
    "start.time": start.time ? timeProblem(start.time) : "Nhập giờ bắt đầu.",
    "end.time": end.time ? timeProblem(end.time) : "Nhập giờ kết thúc.",
    "end.date": dateProblem(end.date),
  };
  if (Object.values(found).some(Boolean)) return found;
  const last = end.date || start.date;
  if (last < start.date) found["end.date"] = "Ngày kết thúc phải từ ngày bắt đầu trở đi.";
  else if (last === start.date && end.time <= start.time) found["end.time"] = "Phải sau giờ bắt đầu. Nếu sang ngày khác, chọn thêm ngày kết thúc.";
  return found;
}

// Sự kiện --------------------------------------------------------------------------

export interface EventValues extends When { title: string; kind: EventKind; subjectId: string; locked: boolean; location: string; notes: string }

export function readEvent(event: EventDTO | null, timezone: string, start: Partial<EventValues> = {}): EventValues {
  if (event) {
    return {
      ...readWhen(event, timezone), title: event.title, kind: event.kind, subjectId: event.subjectId ?? NONE, locked: event.locked,
      location: event.location ?? "", notes: event.notes ?? "",
    };
  }
  const kind = start.kind ?? "class";
  return {
    title: "", subjectId: NONE, start: { date: "", time: "" }, end: { date: "", time: "" }, location: "", notes: "",
    ...start, kind, locked: start.locked ?? kind === "exam",
  };
}

export const eventProblems = (values: EventValues): Problems => ({ title: values.title.trim() ? undefined : "Nhập tên sự kiện.", ...whenProblems(values) });

/** Các ô đã đổi, đúng dạng mà API nhận. Khi tạo mới, truyền `values` cho cả hai. */
export function eventInput({ start, end, subjectId, ...plain }: Partial<EventValues>, values: EventValues): Record<string, unknown> {
  return {
    ...plain,
    ...(subjectId !== undefined && { subjectId: subjectId === NONE ? null : subjectId }),
    ...((start || end) && whenInput(values)),
    // Server tự khóa sự kiện vừa đổi thành lịch thi, nên phải nói rõ khi người dùng đã tắt khóa.
    ...(plain.kind === "exam" && { locked: values.locked }),
  };
}

// Quy tắc lặp ----------------------------------------------------------------------

export interface RuleValues { weekday: string; localStart: string; localEnd: string; startDate: string; endDate: string; intervalWeeks: string; location: string }

export const readRule = (series: Series): RuleValues => ({
  weekday: String(series.weekday), localStart: series.localStart, localEnd: series.localEnd, startDate: series.startDate, endDate: series.endDate,
  intervalWeeks: String(series.intervalWeeks), location: series.location ?? "",
});

/** Mọi ngày có buổi, kể cả buổi đã hủy hay đã dời: cùng luật với `expandSeries` ở server. */
export function sessionDates({ weekday, startDate, endDate, intervalWeeks }: Pick<Rule, "weekday" | "startDate" | "endDate" | "intervalWeeks">): string[] {
  const dates: string[] = [];
  for (let date = addDays(startDate, (weekday - weekdayOf(startDate) + 7) % 7); date <= endDate; date = addDays(date, 7 * intervalWeeks)) dates.push(date);
  return dates;
}

const rangeProblems = (startDate: string, endDate: string): Problems => ({
  startDate: startDate ? dateProblem(startDate) : "Chọn ngày bắt đầu.",
  endDate: !endDate ? "Chọn ngày kết thúc." : dateProblem(endDate)
    ?? (startDate && !dateProblem(startDate) && endDate < startDate ? "Phải từ ngày bắt đầu trở đi." : undefined),
});

export function ruleProblems(rule: RuleValues): Problems {
  const { weekday, localStart, localEnd, startDate, endDate } = rule;
  const found: Problems = {
    weekday: weekday ? undefined : "Chọn thứ trong tuần.",
    localStart: localStart ? timeProblem(localStart) : "Nhập giờ bắt đầu.",
    localEnd: !localEnd ? "Nhập giờ kết thúc." : timeProblem(localEnd)
      ?? (localStart && !timeProblem(localStart) && localEnd <= localStart ? "Phải sau giờ bắt đầu." : undefined),
    ...rangeProblems(startDate, endDate),
  };
  if (!found.weekday && !found.startDate && !found.endDate && !sessionDates(ruleInput(rule) as Rule).length) found.endDate = "Không có buổi nào trong khoảng ngày này.";
  return found;
}

export function ruleInput({ weekday, intervalWeeks, ...plain }: Partial<RuleValues>): Record<string, unknown> {
  return { ...plain, ...(weekday !== undefined && { weekday: Number(weekday) }), ...(intervalWeeks !== undefined && { intervalWeeks: Number(intervalWeeks) }) };
}

// Thời khóa biểu: nhiều buổi trong một lần lưu --------------------------------------

/** `key` chỉ để vẽ danh sách, không được gửi đi. */
export interface SessionValues extends RuleValues { key: number }
/** `startDate`, `endDate` là ngày chung; mỗi buổi vẫn giữ ngày của riêng nó. */
export interface TimetableValues { subjectId: string; title: string; notes: string; startDate: string; endDate: string; sessions: SessionValues[] }
type Dates = Pick<RuleValues, "startDate" | "endDate">;

export const newTimetable = (subjectId = NONE, title = ""): TimetableValues => ({
  subjectId, title, notes: "", startDate: "", endDate: "",
  sessions: [{ key: 0, weekday: "", localStart: "", localEnd: "", startDate: "", endDate: "", intervalWeeks: "1", location: "" }],
});

export const sameDates = (a: Dates, b: Dates) => a.startDate === b.startDate && a.endDate === b.endDate;

/** Đổi ngày chung: buổi nào đang theo ngày chung thì đổi theo, buổi có ngày riêng thì giữ. */
export function changeDates(values: TimetableValues, change: Partial<Dates>): Partial<TimetableValues> {
  return { ...change, sessions: values.sessions.map((session) => (sameDates(session, values) ? { ...session, ...change } : session)) };
}
/** Chép ngày chung vào mọi buổi. */
export const copyDates = ({ startDate, endDate, sessions }: TimetableValues): SessionValues[] => sessions.map((session) => ({ ...session, startDate, endDate }));

/** Buổi mới thường khác thứ nhưng cùng giờ, cùng phòng với buổi trước. */
export const addSession = ({ startDate, endDate, sessions }: TimetableValues): SessionValues[] =>
  [...sessions, { ...sessions.at(-1)!, startDate, endDate, weekday: "", key: Math.max(...sessions.map(({ key }) => key)) + 1 }];

export function timetableProblems(values: TimetableValues): Problems {
  const common = rangeProblems(values.startDate, values.endDate), wrong = Boolean(common.startDate || common.endDate);
  const found: Problems = { title: values.title.trim() ? undefined : "Nhập tên hiện trên lịch." };
  for (const [i, session] of values.sessions.entries()) {
    const problems = ruleProblems(session);
    // Ngày chung sai thì báo một lần, ở ô ngày chung.
    if (wrong && sameDates(session, values)) {
      Object.assign(found, common);
      delete problems.startDate;
      delete problems.endDate;
    }
    for (const [field, problem] of Object.entries(problems)) found[`sessions.${i}.${field}`] = problem;
  }
  return found;
}

export const timetableInput = ({ subjectId, title, notes, sessions }: TimetableValues) => ({
  title, kind: "class", subjectId: subjectId === NONE ? null : subjectId, notes, sessions: sessions.map(({ key: _, ...rule }) => ruleInput(rule)),
});

// Các buổi của một lịch --------------------------------------------------------------

export type SeriesDetail = Series & { exceptions: SeriesException[] };
export interface Session extends When {
  /** Ngày gốc: `occurrenceDate` của API. */
  originalDate: string;
  state: "normal" | "moved" | "cancelled";
  location: string | null;
}

/** Theo múi giờ của lịch, như API nhận. */
export function sessionOf(series: SeriesDetail, originalDate: string): Session {
  const exception = series.exceptions.find(({ occurrenceDate }) => occurrenceDate === originalDate);
  const planned: When = { start: { date: originalDate, time: series.localStart }, end: { date: "", time: series.localEnd } };
  if (exception?.action !== "moved") return { ...planned, originalDate, state: exception ? "cancelled" : "normal", location: series.location };
  const when = readWhen({ startAt: exception.startAt!, endAt: exception.endAt! }, series.timezone);
  return {
    ...when, originalDate, state: JSON.stringify(when) === JSON.stringify(planned) ? "normal" : "moved",
    location: exception.location === null ? series.location : exception.location || null,
  };
}

/** "07:30–09:30", và ngày kết thúc khi sang ngày khác. */
export const hours = ({ start, end }: When) => `${start.time}–${end.time}${end.date && end.date !== start.date ? ` (${fullDay(end.date)})` : ""}`;

export const INTERVALS = ["Mỗi tuần", "2 tuần một lần", "3 tuần một lần", "4 tuần một lần"];

// Trùng giờ --------------------------------------------------------------------------

const TYPES: Record<Clash["type"], string> = { event: "Sự kiện", series: "Buổi học", hub_event: "Lịch họp nhóm", block: "Phiên làm việc" };

/** Trùng với gì, vào lúc nào, theo múi giờ hồ sơ. Hai buổi vừa lưu mà trùng nhau thì server báo từ cả hai phía; ở đây chỉ còn một. */
export function clashLines(clashes: Clash[], timezone: string): { key: string; what: string; when: string }[] {
  const seen = new Set<string>();
  return clashes.flatMap(({ itemId, id, type, title, startAt, endAt, count }) => {
    if (seen.has(`${id} ${itemId}`)) return [];
    seen.add(`${itemId} ${id}`);
    const when = readWhen({ startAt, endAt }, timezone);
    return [{ key: `${itemId} ${id}`, what: `${TYPES[type]} “${title}”`, when: `${fullDay(when.start.date)}, ${hours(when)}${count > 1 ? `, và ${count - 1} lần nữa` : ""}` }];
  });
}
