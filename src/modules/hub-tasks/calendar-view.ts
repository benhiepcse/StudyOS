import type { MemberDTO } from "@/modules/hubs/domain";
import { whenProblems, readWhen, whenInput, type When } from "@/modules/calendar/eventForm";
import { addDays, localParts, showDate, WEEKDAYS, weekdayOf } from "@/shared/time/local";
import type { HubEventDTO, HubTaskDTO, LabelDTO, SprintDTO, WorkDTO } from "./domain";
import { fullUrl, linkProblems } from "./links";
import { ALL, isLate, readFilters, shows, type Filters } from "./plan";

// Lịch của Hub trong trình duyệt: hàm thuần. Không gì ở đây biết về lịch riêng của ai.

export type HubItemKind = "sprint" | "planned" | "milestone" | "deadline" | "meeting";

export interface HubItem {
  /** `{loại}:{id}` */
  key: string;
  kind: HubItemKind;
  id: string;
  title: string;
  /** Ngày đầu và ngày cuối theo múi giờ của người xem, tính cả hai. */
  from: string;
  to: string;
  /** Thời điểm; với Sprint, mốc và việc dự kiến là chữ của ngày, chỉ để xếp thứ tự. Chỉ lịch họp có `endAt`. */
  startAt: string;
  endAt: string | null;
  /** "14:30": giờ của hạn. */
  time: string | null;
  /** Người làm, người chính trước. */
  who: string[];
  done: boolean;
  late: boolean;
  location: string | null;
  link: string | null;
}

/** Bộ lọc của Lịch. Khác Board ở một chỗ: chưa chọn Sprint thì hiện mọi Sprint, vì lịch đã được giới hạn bằng ngày. */
export function calendarFilters(params: Pick<URLSearchParams, "get">, sprints: SprintDTO[], labels: LabelDTO[] = []): Filters {
  const found = readFilters(params, sprints, labels);
  return found.sprint === params.get("sprint") ? found : { ...found, sprint: ALL };
}

/** Bộ lọc người, ưu tiên và nhãn chỉ áp dụng cho task. Mốc và lịch họp là của cả nhóm nên luôn hiện. */
export function hubItems({ tasks, sprints, milestones }: WorkDTO, meetings: HubEventDTO[], filters: Filters, now: number, timezone: string): HubItem[] {
  const blank = { endAt: null, time: null, who: [], done: false, late: false, location: null, link: null };
  const items: HubItem[] = [];
  for (const { id, name, startOn, endOn, state } of sprints) {
    if (filters.sprint !== ALL && filters.sprint !== id) continue;
    items.push({ ...blank, key: `sprint:${id}`, kind: "sprint", id, title: name, from: startOn, to: endOn, startAt: startOn, done: state === "completed" });
  }
  for (const task of tasks.filter(shows(filters))) {
    const { id, title, plannedStartAt, plannedEndAt, dueAt } = task, done = task.status === "done", who = task.assignees.map(({ userId }) => userId);
    if (plannedStartAt && plannedEndAt) {
      const { from, to } = plannedDays(plannedStartAt, plannedEndAt, timezone);
      items.push({ ...blank, key: `planned:${id}`, kind: "planned", id, title, from, to, startAt: from, who, done });
    }
    if (dueAt) {
      const { date, time } = localParts(dueAt, timezone);
      items.push({ ...blank, key: `deadline:${id}`, kind: "deadline", id, title, from: date, to: date, startAt: dueAt, time, who, done, late: isLate(task, now) });
    }
  }
  for (const { id, title, dueOn, doneAt } of milestones) items.push({ ...blank, key: `milestone:${id}`, kind: "milestone", id, title, from: dueOn, to: dueOn, startAt: dueOn, done: doneAt !== null });
  for (const { id, title, startAt, endAt, location, link } of meetings) {
    items.push({ ...blank, key: `meeting:${id}`, kind: "meeting", id, title, from: localParts(startAt, timezone).date, to: localParts(endAt, timezone).date, startAt, endAt, location, link });
  }
  return items;
}

/** Ngày cuối là ngày còn có việc: kết thúc lúc 00:00 là hết ngày hôm trước. */
export function plannedDays(startAt: string, endAt: string, timezone: string) {
  return { from: localParts(startAt, timezone).date, to: localParts(Date.parse(endAt) - 1, timezone).date };
}

/** Agenda ghi mỗi thứ một lần, ở ngày đầu của nó còn nằm trong khoảng đang xem; các cách xem khác vẽ cả dải. */
export const agendaDay = ({ from }: HubItem, first: string) => (from < first ? first : from);

const ORDER: Record<HubItemKind, number> = { sprint: 0, milestone: 1, deadline: 2, planned: 3, meeting: 4 };
export const orderOf = ({ kind, startAt }: HubItem) => `${ORDER[kind]} ${startAt}`;

/** "T2, 28/12", hoặc "T2, 28/12 – T4, 30/12". */
export function daysText(from: string, to: string): string {
  const day = (date: string) => `${WEEKDAYS[weekdayOf(date)]}, ${showDate(date).slice(0, 5)}`;
  return from === to ? day(from) : `${day(from)} – ${day(to)}`;
}

/** Ngày dự kiến sau khi kéo: giờ trong ngày giữ nguyên. */
export function shiftedPlan({ plannedStartAt, plannedEndAt }: HubTaskDTO, days: number, timezone: string) {
  const move = (instant: string) => { const { date, time } = localParts(instant, timezone); return { date: addDays(date, days), time }; };
  return { start: move(plannedStartAt!), end: move(plannedEndAt!) };
}
/** Hạn sau khi kéo: cùng giờ, ngày khác. */
export function shiftedDue(dueAt: string, days: number, timezone: string) {
  const { date, time } = localParts(dueAt, timezone);
  return { date: addDays(date, days), time };
}

// Người --------------------------------------------------------------------------

const PEOPLE = ["courses", "focus", "analytics", "tasks", "dashboard", "exams", "calendar", "goals", "grades", "hub"];
/** Màu của từng người, theo thứ tự vào nhóm nên mọi máy thấy giống nhau. Chữ cái đầu và tên luôn đi kèm màu. */
export const peopleColors = (members: MemberDTO[]) =>
  new Map([...members].sort((a, b) => Date.parse(a.joinedAt) - Date.parse(b.joinedAt) || (a.userId < b.userId ? -1 : 1)).map(({ userId }, i) => [userId, PEOPLE[i % PEOPLE.length]!]));

// Form lịch họp ------------------------------------------------------------------

export interface MeetingValues extends When { title: string; location: string; link: string }

export const readMeeting = (meeting: HubEventDTO | null, timezone: string, start?: When): MeetingValues => (meeting
  ? { ...readWhen(meeting, timezone), title: meeting.title, location: meeting.location ?? "", link: meeting.link ?? "" }
  : { title: "", location: "", link: "", start: { date: "", time: "" }, end: { date: "", time: "" }, ...start });

export const meetingProblems = (values: MeetingValues) => ({
  title: values.title.trim() ? undefined : "Nhập tên buổi họp.",
  ...whenProblems(values),
  link: values.link.trim() ? linkProblems({ url: values.link, title: "-" }).url : undefined,
});

/** Các ô đã đổi, theo dạng API nhận. Khi tạo mới, truyền `values` cho cả hai. */
export const meetingInput = ({ start, end, link, ...plain }: Partial<MeetingValues>, values: MeetingValues) => ({
  ...plain, ...(link !== undefined && { link: fullUrl(link) || null }), ...((start || end) && whenInput(values)),
});
