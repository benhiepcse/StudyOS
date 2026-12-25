import type { Clash } from "@/modules/calendar/domain";
import { deleteEvent, getEvent, insertEvent, replaceEvent, type SavedEventDTO } from "@/modules/calendar/event-service";
import { examEvents } from "@/modules/calendar/fixed";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { instantAt, profileZone } from "@/shared/time/zone";
import { type ExamDTO, toExam } from "./domain";
import type { ExamPatch, NewExamInput } from "./schema";

// Kỳ thi là dòng `kind = 'exam'` của app.calendar_events, không có bảng riêng, nên lịch và trang này không thể lệch nhau.
// Giờ thi luôn khóa với /events; chỉ các hàm ở đây đổi được.

/** Trùng lịch chỉ là cảnh báo; kỳ thi đã được lưu. */
export type SavedExamDTO = ExamDTO & { warnings: Clash[] };
const toSaved = ({ warnings, ...event }: SavedEventDTO): SavedExamDTO => ({ ...toExam(event), warnings });

/** Mọi kỳ thi, cả đã qua, theo giờ bắt đầu. */
export async function listExams(tx: Tx): Promise<ExamDTO[]> {
  return (await examEvents(tx)).map(toExam);
}

export async function getExam(tx: Tx, id: string): Promise<ExamDTO> {
  return toExam(await examEvent(tx, id));
}

async function examEvent(tx: Tx, id: string) {
  const event = await getEvent(tx, id);
  if (event.kind !== "exam") throw new ApiError("NOT_FOUND", 404);
  return event;
}

export async function createExam(tx: Tx, input: NewExamInput): Promise<SavedExamDTO> {
  const { subjectId, title, start, durationMin, location = null, notes = null } = input;
  const write = await beginWrite(tx, { plan: true });
  await existingSubject(write, subjectId);
  const startAt = instantAt(start, await profileZone(tx));
  const endAt = endOf(startAt, durationMin * 60_000);
  return toSaved(await insertEvent(write, { kind: "exam", locked: true, subjectId, title, startAt, endAt, location, notes }));
}

export async function updateExam(tx: Tx, id: string, version: number, input: ExamPatch): Promise<SavedExamDTO> {
  const write = await beginWrite(tx, { plan: true });
  const before = await examEvent(write, id);
  if (before.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  const { subjectId, title, start, durationMin, location, notes } = input;
  if (subjectId) await existingSubject(write, subjectId);
  const startAt = start ? instantAt(start, await profileZone(tx)) : new Date(before.startAt);
  const endAt = endOf(startAt, durationMin ? durationMin * 60_000 : Date.parse(before.endAt) - Date.parse(before.startAt));
  return toSaved(await replaceEvent(write, id, version, {
    kind: "exam",
    locked: true,
    subjectId: subjectId ?? before.subjectId,
    title: title ?? before.title,
    startAt,
    endAt,
    location: location === undefined ? before.location : location,
    notes: notes === undefined ? before.notes : notes,
  }));
}

/** Đọc trước khi khóa vẫn an toàn: đổi loại sự kiện cũng tăng `version`, mà deleteEvent so lại nó. */
export async function deleteExam(tx: Tx, id: string, version: number): Promise<void> {
  await examEvent(tx, id);
  await deleteEvent(tx, id, version);
}

const LATEST_END = Date.parse("2100-01-02T00:00:00Z"); // trùng CHECK trong 0005_events.sql

function endOf(startAt: Date, lengthMs: number): Date {
  const endAt = new Date(startAt.getTime() + lengthMs);
  if (endAt.getTime() >= LATEST_END) throw invalid({ durationMin: ["Kỳ thi phải kết thúc trong năm 2099."] });
  return endAt;
}
