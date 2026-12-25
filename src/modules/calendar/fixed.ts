import type { Tx } from "@/shared/db/client";
import { dayRange, type TimeRange } from "@/shared/time/range";
import { profileZone } from "@/shared/time/zone";
import { type Clash, type EventDTO, findClashes, type HubRef, type Interval, type Slot } from "./domain";
import { hubOf } from "./hub";
import type { RangeQuery } from "./schema";
import { expandSeries, type Occurrence, type Series, type SeriesException } from "./series";

// Đọc những gì đang có trên lịch trong một khoảng thời gian: sự kiện, buổi học, lịch họp nhóm, và phiên khi tìm trùng lịch.
// Hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập.

/** Các ngày `from` đến `to` (tính cả hai) theo múi giờ hồ sơ. */
export async function queryRange(tx: Tx, { from, to }: RangeQuery): Promise<TimeRange> {
  const zone = await profileZone(tx);
  return { from: dayRange(Temporal.PlainDate.from(from), zone).from, to: dayRange(Temporal.PlainDate.from(to), zone).to };
}

/** Khoảng nhỏ nhất chứa mọi mục. Phải có ít nhất một mục. */
export function spanOf(items: Interval[]): TimeRange {
  const at = (ms: number) => Temporal.Instant.fromEpochMilliseconds(ms);
  return {
    from: at(items.reduce((min, item) => Math.min(min, Date.parse(item.startAt)), Infinity)),
    to: at(items.reduce((max, item) => Math.max(max, Date.parse(item.endAt)), -Infinity)),
  };
}

/**
 * Điều kiện "chạm vào khoảng" cho một bảng có start_at và end_at. `longest` là độ dài lớn nhất mà CHECK của bảng cho
 * phép (giờ): nhờ nó chỉ mục trên start_at chặn được cả hai đầu, không phải duyệt cả lịch sử.
 */
const touching = (tx: Tx, { from, to }: TimeRange, longest: number) => tx`
  start_at > ${from.subtract({ hours: longest }).toString()} and start_at < ${to.toString()} and end_at > ${from.toString()}`;

// Sự kiện đơn -------------------------------------------------------------------

type EventRow = Omit<EventDTO, "startAt" | "endAt"> & { startAt: Date; endAt: Date };

/** Lịch thi luôn khóa, kể cả dòng từng được mở khóa trước đợt 9. */
export const eventColumns = (tx: Tx) => tx`
  id, subject_id as "subjectId", kind, title, start_at as "startAt", end_at as "endAt", locked or kind = 'exam' as locked,
  location, notes, version`;

export const toEvent = (row: EventRow): EventDTO => ({
  ...row,
  startAt: row.startAt.toISOString(),
  endAt: row.endAt.toISOString(),
});

export async function eventsBetween(tx: Tx, range: TimeRange): Promise<EventDTO[]> {
  const rows = await tx<EventRow[]>`
    select ${eventColumns(tx)} from app.calendar_events
    where deleted_at is null and ${touching(tx, range, 744)}
    order by start_at, id`;
  return rows.map(toEvent);
}

/** Mọi kỳ thi, cả đã qua. */
export async function examEvents(tx: Tx): Promise<EventDTO[]> {
  const rows = await tx<EventRow[]>`
    select ${eventColumns(tx)} from app.calendar_events
    where deleted_at is null and kind = 'exam' order by start_at, id`;
  return rows.map(toEvent);
}

// Lịch họp nhóm ----------------------------------------------------------------

export type Meeting = Interval & { id: string; title: string; location: string | null; version: number; hub: HubRef };

/** Lịch họp của mọi Hub mà người gọi đang ở trong; RLS lọc. Ai cũng đọc như vậy, nên không cần dòng nào cho từng người. */
export async function meetingsBetween(tx: Tx, range: TimeRange): Promise<Meeting[]> {
  const rows = await tx<(Omit<Meeting, "startAt" | "endAt"> & { startAt: Date; endAt: Date })[]>`
    select e.id, e.title, e.start_at as "startAt", e.end_at as "endAt", e.location, e.version, ${hubOf(tx, tx`e.hub_id`)} as hub
    from app.hub_events e
    where deleted_at is null and ${touching(tx, range, 24)}
    order by start_at, id`;
  return rows.map((row) => ({ ...row, startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() }));
}

// Buổi học ----------------------------------------------------------------------

/** Một buổi kèm những gì lịch cần để vẽ và để sửa. `version` là của quy tắc, dùng cho `If-Match`. */
export type OccurrenceDTO = Occurrence & Pick<Series, "title" | "kind" | "subjectId" | "timezone" | "version">;

/** Cột của Series. Ngày và giờ lấy dạng chữ: driver mặc định đổi `date` thành Date theo UTC. */
export const seriesColumns = (tx: Tx) => tx`
  id, subject_id as "subjectId", kind, title, weekday, left(local_start::text, 5) as "localStart",
  left(local_end::text, 5) as "localEnd", timezone, start_date::text as "startDate", end_date::text as "endDate",
  interval_weeks as "intervalWeeks", location, notes, version`;

export const exceptionsJson = (tx: Tx) => tx`
  coalesce(json_agg(json_build_object('occurrenceDate', occurrence_date, 'action', action, 'startAt', start_at,
    'endAt', end_at, 'location', location) order by occurrence_date), '[]')`;

/**
 * Các buổi chạm vào khoảng, kể cả buổi được dời từ nơi khác vào.
 *
 * Không đọc hết lịch: chỉ lấy quy tắc có ngày chạm khoảng, cộng quy tắc có buổi dời vào khoảng, tìm bằng chỉ mục
 * event_series_exceptions_moved. Với các quy tắc đó, chỉ lấy ngoại lệ có ngày gốc trong khoảng (bị hủy hay dời đi)
 * hoặc được dời vào. Ngày nới thêm một mỗi bên vì múi giờ lệch UTC tối đa 14 giờ.
 */
export async function occurrencesBetween(tx: Tx, range: TimeRange): Promise<OccurrenceDTO[]> {
  const utcDate = (instant: Temporal.Instant) => instant.toZonedDateTimeISO("UTC").toPlainDate();
  const first = String(utcDate(range.from).subtract({ days: 1 }));
  const last = String(utcDate(range.to).add({ days: 1 }));
  const movedIn = tx`action = 'moved' and ${touching(tx, range, 14)}`;
  const rows = await tx<(Series & { exceptions: SeriesException[] })[]>`
    select ${seriesColumns(tx)}, (
      select ${exceptionsJson(tx)} from app.event_series_exceptions
      where series_id = s.id and deleted_at is null and (occurrence_date between ${first} and ${last} or (${movedIn}))
    ) as exceptions
    from app.event_series s
    where deleted_at is null and (
      (start_date <= ${last} and end_date >= ${first})
      or id in (select series_id from app.event_series_exceptions where deleted_at is null and ${movedIn})
    )`;
  return rows
    .flatMap(({ exceptions, ...series }) => {
      const { title, kind, subjectId, timezone, version } = series;
      return expandSeries(series, exceptions, range).map((item) => ({ ...item, title, kind, subjectId, timezone, version }));
    })
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt) || (a.key < b.key ? -1 : 1));
}

// Trùng lịch --------------------------------------------------------------------

export const eventSlot = ({ id, title, startAt, endAt }: EventDTO): Slot => ({
  ref: `event:${id}`, type: "event", id, title, startAt, endAt,
});

export const occurrenceSlot = ({ key, seriesId, startAt, endAt }: Occurrence, title: string): Slot => ({
  ref: key, type: "series", id: seriesId, title, startAt, endAt,
});

const meetingSlot = ({ id, title, startAt, endAt }: Meeting): Slot => ({
  ref: `hub-event:${id}`, type: "hub_event", id, title, startAt, endAt,
});

/** Lịch cố định: sự kiện, buổi học và lịch họp nhóm. */
export async function fixedBetween(tx: Tx, range: TimeRange): Promise<Slot[]> {
  const events = await eventsBetween(tx, range);
  return fixedSlots(events, await occurrencesBetween(tx, range), await meetingsBetween(tx, range));
}

export const fixedSlots = (events: EventDTO[], occurrences: OccurrenceDTO[], meetings: Meeting[]): Slot[] => [
  ...events.map(eventSlot),
  ...occurrences.map((item) => occurrenceSlot(item, item.title)),
  ...meetings.map(meetingSlot),
];

/** Những gì trùng giờ với các mục vừa lưu, kể cả giữa chúng với nhau. Gọi sau khi ghi. */
export async function clashesOf(tx: Tx, mine: Slot[]): Promise<Clash[]> {
  if (!mine.length) return [];
  const range = spanOf(mine);
  const blocks = await tx<{ id: string; title: string; startAt: Date; endAt: Date }[]>`
    select b.id, coalesce(t.title, b.hub_task_title) as title, b.start_at as "startAt", b.end_at as "endAt"
    from (
      select id, task_id, hub_task_title, start_at, end_at from app.time_blocks
      where deleted_at is null and placement = 'placed' and ${touching(tx, range, 24)}
    ) b left join app.tasks t on t.id = b.task_id`;
  const blockSlots = blocks.map(({ id, title, startAt, endAt }): Slot => ({
    ref: `block:${id}`, type: "block", id, title, startAt: startAt.toISOString(), endAt: endAt.toISOString(),
  }));
  return findClashes(mine, [...(await fixedBetween(tx, range)), ...blockSlots]);
}
