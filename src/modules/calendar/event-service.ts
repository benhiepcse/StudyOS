import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { instantAt, profileZone } from "@/shared/time/zone";
import type { Clash, EventDTO } from "./domain";
import { clashesOf, eventColumns, eventsBetween, eventSlot, queryRange, toEvent } from "./fixed";
import type { EventPatch, NewEventInput, RangeQuery } from "./schema";

// Sự kiện đơn. Hàm nhận `tx` từ withActor, RLS lọc theo người dùng. Mọi lệnh ghi đều đổi lịch nên dùng `plan: true`.

const MAX_EVENT_MS = 744 * 3_600_000; // 31 ngày, trùng CHECK trong 0005_events.sql

/** Trùng lịch chỉ là cảnh báo; sự kiện đã được lưu. */
export type SavedEventDTO = EventDTO & { warnings: Clash[] };

type EventRow = Parameters<typeof toEvent>[0];
type EventValues = Omit<EventRow, "id" | "version">;

/** Sự kiện có ít nhất một phần nằm trong các ngày `from` đến `to` (tính cả hai) theo múi giờ hồ sơ. */
export async function listEvents(tx: Tx, query: RangeQuery): Promise<EventDTO[]> {
  return eventsBetween(tx, await queryRange(tx, query));
}

export async function getEvent(tx: Tx, id: string): Promise<EventDTO> {
  const [row] = await tx<EventRow[]>`
    select ${eventColumns(tx)} from app.calendar_events where id = ${id} and deleted_at is null`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return toEvent(row);
}

export async function createEvent(tx: Tx, input: NewEventInput): Promise<SavedEventDTO> {
  const { title, kind, subjectId = null, start, end, locked = kind === "exam", location = null, notes = null } = input;
  const write = await beginWrite(tx, { plan: true });
  checkExamLock(kind, input.locked);
  if (subjectId) await existingSubject(write, subjectId);
  const zone = await profileZone(tx);
  const [startAt, endAt] = [instantAt(start, zone), instantAt(end, zone)];
  checkLength(startAt, endAt);
  return insertEvent(write, { title, kind, subjectId, startAt, endAt, locked, location, notes });
}

/** Ghi một dòng đã kiểm tra xong. Trang Lịch thi cũng dùng. */
export async function insertEvent(tx: WriteTx, event: EventValues): Promise<SavedEventDTO> {
  const { title, kind, subjectId, startAt, endAt, locked, location, notes } = event;
  const [row] = await tx<EventRow[]>`
    insert into app.calendar_events (owner_id, subject_id, kind, title, start_at, end_at, locked, location, notes)
    values (app.actor_id(), ${subjectId}, ${kind}, ${title}, ${startAt}, ${endAt}, ${locked}, ${location}, ${notes})
    returning ${eventColumns(tx)}`;
  return withWarnings(tx, row);
}

/**
 * Như phiên làm việc: sự kiện khóa không đổi được giờ, kể cả khi cùng lệnh đó xin mở khóa. Lịch thi thì không mở khóa được
 * ở đây: giờ thi chỉ đổi ở trang Lịch thi.
 */
export async function updateEvent(tx: Tx, id: string, version: number, input: EventPatch): Promise<SavedEventDTO> {
  const write = await beginWrite(tx, { plan: true });
  const before = await getEvent(tx, id);
  if (before.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  const { start, end, ...given } = input;
  checkExamLock(given.kind ?? before.kind, given.locked);
  if (given.subjectId) await existingSubject(write, given.subjectId);
  // Đổi thành lịch thi thì khóa luôn, như khi tạo lịch thi.
  const becomesExam = given.kind === "exam" && before.kind !== "exam";
  const next = { ...before, locked: before.locked || becomesExam, ...given };
  const zone = await profileZone(tx);
  const startAt = start ? instantAt(start, zone) : new Date(before.startAt);
  const endAt = end ? instantAt(end, zone) : new Date(before.endAt);
  if (startAt.toISOString() !== before.startAt || endAt.toISOString() !== before.endAt) {
    if (before.locked) throw new ApiError(before.kind === "exam" ? "EXAM_LOCKED" : "EVENT_LOCKED", 409);
    checkLength(startAt, endAt);
  }
  return replaceEvent(write, id, version, { ...next, startAt, endAt });
}

/** Thay mọi trường bằng giá trị đã kiểm tra xong. Trang Lịch thi cũng dùng. */
export async function replaceEvent(tx: WriteTx, id: string, version: number, next: EventValues): Promise<SavedEventDTO> {
  const [row] = await tx<EventRow[]>`
    update app.calendar_events set
      subject_id = ${next.subjectId},
      kind = ${next.kind},
      title = ${next.title},
      start_at = ${next.startAt},
      end_at = ${next.endAt},
      locked = ${next.locked},
      location = ${next.location},
      notes = ${next.notes},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${eventColumns(tx)}`;
  if (!row) throw await staleOrMissing(tx, "calendar_events", id);
  return withWarnings(tx, row);
}

/** Sự kiện khóa vẫn xóa được: khóa chỉ giữ giờ. */
export async function deleteEvent(tx: Tx, id: string, version: number): Promise<void> {
  await beginWrite(tx, { plan: true });
  const { count } = await tx`
    update app.calendar_events set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "calendar_events", id);
}

async function withWarnings(tx: Tx, row: EventRow): Promise<SavedEventDTO> {
  const event = toEvent(row);
  return { ...event, warnings: await clashesOf(tx, [eventSlot(event)]) };
}

function checkExamLock(kind: EventDTO["kind"], locked: boolean | undefined): void {
  if (kind === "exam" && locked === false) throw invalid({ locked: ["Lịch thi luôn khóa. Đổi ngày giờ ở trang Lịch thi."] });
}

function checkLength(startAt: Date, endAt: Date): void {
  const length = endAt.getTime() - startAt.getTime();
  if (length <= 0) throw invalid({ end: ["Giờ kết thúc phải sau giờ bắt đầu."] });
  if (length > MAX_EVENT_MS) throw invalid({ end: ["Mỗi sự kiện dài tối đa 31 ngày."] });
}
