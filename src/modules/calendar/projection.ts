import type { SubjectDTO } from "@/modules/academic/service";
import type { Tx } from "@/shared/db/client";
import type { TimeRange } from "@/shared/time/range";
import { KIND_PREFIX } from "@/modules/study-plan/domain";
import { type CalendarItem, type HubRef, touches } from "./domain";
import { eventsBetween, fixedSlots, meetingsBetween, occurrencesBetween, queryRange } from "./fixed";
import { myHubTasks } from "./hub";
import type { CalendarQuery } from "./schema";
import { blockRowsBetween, toBlock } from "./service";

// Lịch tổng hợp: chỉ đọc, số câu truy vấn cố định dù dữ liệu nhiều hay ít. Gọi trong withActor với `snapshot`, để sáu
// nguồn đến từ cùng một thời điểm.

type Filters = Pick<CalendarQuery, "subjectIds" | "kinds">;
type HubDeadline = { id: string; title: string; dueAt: Date; completed: boolean; version: number; hub: HubRef };
type Deadline = { id: string; title: string; dueAt: Date; subjectId: string | null; completed: boolean; version: number };

/** Mọi mục chạm vào các ngày `from` đến `to` (tính cả hai) theo múi giờ hồ sơ, xếp theo giờ bắt đầu. */
export async function getCalendar(tx: Tx, { from, to, ...filters }: CalendarQuery): Promise<CalendarItem[]> {
  return calendarBetween(tx, await queryRange(tx, { from, to }), filters);
}

/** Những trường không phải nguồn nào cũng có. */
const BLANK = {
  endAt: null, location: null, locked: false, moved: false, conflict: null, completed: false, taskId: null,
  hubTaskId: null, hub: null, originalDate: null, timezone: null, studyPlanId: null, studyKind: null,
} as const;

/** Lọc sau khi tính `conflict`: ẩn lịch học đi không làm phiên hết trùng với nó. */
export async function calendarBetween(tx: Tx, range: TimeRange, { subjectIds, kinds }: Filters): Promise<CalendarItem[]> {
  // Phiên dài tối đa 24 giờ, nên nới 24 giờ mỗi bên là đủ mọi thứ mà một phiên chạm vào khoảng có thể trùng.
  const around = { from: range.from.subtract({ hours: 24 }), to: range.to.add({ hours: 24 }) };
  const events = await eventsBetween(tx, around);
  const occurrences = await occurrencesBetween(tx, around);
  const meetings = await meetingsBetween(tx, around);
  const blocks = await blockRowsBetween(tx, range);
  const deadlines = await tx<Deadline[]>`
    select id, title, due_at as "dueAt", subject_id as "subjectId", status = 'completed' as completed, version
    from app.tasks where deleted_at is null and due_at >= ${range.from.toString()} and due_at < ${range.to.toString()}`;
  const hubDeadlines = await tx<HubDeadline[]>`
    select h.id, h.title, h.due_at as "dueAt", h.done as completed, h.version, h.hub from ${myHubTasks(tx)}
    where h.due_at >= ${range.from.toString()} and h.due_at < ${range.to.toString()}`;
  const subjects = await tx<Pick<SubjectDTO, "id" | "color">[]>`select id, color from app.subjects where deleted_at is null`;

  const colors = new Map(subjects.map(({ id, color }) => [id, color]));
  const color = (subjectId: string | null) => (subjectId && colors.get(subjectId)) || null;
  const fixed = fixedSlots(events, occurrences, meetings);
  const seen = { startAt: range.from.toString(), endAt: range.to.toString() };
  const items: CalendarItem[] = [];
  for (const event of events) {
    if (!touches(event, seen)) continue;
    const { id, title, startAt, endAt, subjectId, location, locked, version } = event;
    items.push({
      ...BLANK, key: `event:${id}`, kind: event.kind === "meeting" || event.kind === "other" ? "event" : event.kind,
      source: "event", sourceId: id, version, title, startAt, endAt, subjectId, color: color(subjectId), location, locked,
    });
  }
  for (const session of occurrences) {
    if (!touches(session, seen)) continue;
    const { key, seriesId, title, startAt, endAt, subjectId, location, moved, originalDate, timezone, version } = session;
    items.push({
      ...BLANK, key, kind: session.kind === "class" ? "class" : "event", source: "series", sourceId: seriesId, version,
      title, startAt, endAt, subjectId, color: color(subjectId), location, moved, originalDate, timezone,
    });
  }
  for (const meeting of meetings) {
    if (!touches(meeting, seen)) continue;
    const { id, title, startAt, endAt, location, version, hub } = meeting;
    items.push({
      ...BLANK, key: `hub-event:${id}`, kind: "event", source: "hub_event", sourceId: id, version, title, startAt, endAt,
      subjectId: null, color: hub.color, location, locked: true, hub,
    });
  }
  for (const row of blocks) {
    if (row.displaced) continue; // không có chỗ trên lịch; /time-blocks vẫn trả để người dùng đặt giờ mới
    const { id, taskId, hubTaskId, hub, taskTitle, startAt, endAt, locked, conflict, version, studyPlanId, studyKind } = toBlock(row, fixed);
    items.push({
      ...BLANK, key: `block:${id}`, kind: "block", source: "block", sourceId: id, version, startAt, endAt,
      title: studyKind ? KIND_PREFIX[studyKind] + taskTitle : taskTitle, studyPlanId, studyKind, subjectId: row.subjectId, color: hub?.color ?? color(row.subjectId), locked, conflict, completed: row.taskCompleted, taskId,
      hubTaskId, hub,
    });
  }
  for (const { id, title, dueAt, subjectId, completed, version } of deadlines) {
    items.push({
      ...BLANK, key: `task:${id}:due`, kind: "deadline", source: "task", sourceId: id, version, title,
      startAt: dueAt.toISOString(), subjectId, color: color(subjectId), locked: true, completed, taskId: id,
    });
  }
  for (const { id, title, dueAt, completed, version, hub } of hubDeadlines) {
    items.push({
      ...BLANK, key: `hub-task:${id}:due`, kind: "deadline", source: "hub_task", sourceId: id, version, title,
      startAt: dueAt.toISOString(), subjectId: null, color: hub.color, locked: true, completed, hubTaskId: id, hub,
    });
  }
  return items
    .filter(({ kind, subjectId }) =>
      (!kinds || kinds.includes(kind)) && (!subjectIds || (subjectId !== null && subjectIds.includes(subjectId))))
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || (a.key < b.key ? -1 : 1));
}
