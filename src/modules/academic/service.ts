import { calendarBetween } from "@/modules/calendar/projection";
import { detachSubjectFromCalendar } from "@/modules/calendar/service";
import { detachSubjectFromGoals } from "@/modules/goals/service";
import { deleteSubjectGrades } from "@/modules/grades/service";
import { detachSubject, subjectProgress } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import type {
  NewSubjectInput,
  NewTopicInput,
  SemesterInput,
  SubjectColor,
  SubjectPatch,
  TopicPatch,
} from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập, nên câu truy vấn
// không lọc user_id. Môn học không làm thay đổi lịch, nên các lệnh ghi ở đây dùng `plan: false`.

export type SemesterDTO = { id: string; name: string; version: number };
export type SubjectDTO = {
  id: string;
  semesterId: string;
  name: string;
  color: SubjectColor;
  notes: string | null;
  archivedAt: string | null;
  version: number;
};
/** Tình hình của một môn trên thẻ của nó. Giờ là thời điểm UTC dạng ISO. */
export type SubjectOverviewDTO = {
  subjectId: string;
  done: number;
  total: number;
  /** Buổi học và kỳ thi bắt đầu trong hai tuần tới, gần nhất. */
  nextClass: { startAt: string; location: string | null } | null;
  nextExam: { startAt: string; title: string } | null;
};
export type TopicDTO = { id: string; subjectId: string; name: string; notes: string | null; version: number };

// Học kỳ ------------------------------------------------------------------------

/** Mới tạo đứng trước. */
export async function listSemesters(tx: Tx): Promise<SemesterDTO[]> {
  return tx<SemesterDTO[]>`
    select id, name, version from app.semesters where deleted_at is null order by created_at desc, id`;
}

export async function getSemester(tx: Tx, id: string): Promise<SemesterDTO> {
  const [semester] = await tx<SemesterDTO[]>`
    select id, name, version from app.semesters where id = ${id} and deleted_at is null`;
  if (!semester) throw new ApiError("NOT_FOUND", 404);
  return semester;
}

export async function createSemester(tx: Tx, input: SemesterInput): Promise<SemesterDTO> {
  await beginWrite(tx, { plan: false });
  const [semester] = await tx<SemesterDTO[]>`
    insert into app.semesters (user_id, name) values (app.actor_id(), ${input.name}) returning id, name, version`;
  return semester;
}

export async function updateSemester(tx: Tx, id: string, version: number, input: SemesterInput): Promise<SemesterDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const [semester] = await tx<SemesterDTO[]>`
    update app.semesters set name = ${input.name}, version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning id, name, version`;
  if (!semester) throw await staleOrMissing(locked, "semesters", id);
  return semester;
}

/** Từ chối khi còn môn, kể cả môn đã lưu trữ: xóa học kỳ không được kéo theo lịch sử học. */
export async function deleteSemester(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.semesters set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "semesters", id);
  // Kiểm tra sau câu UPDATE để học kỳ không có hoặc bản cũ báo đúng lỗi của nó; ném lỗi thì UPDATE được hoàn tác.
  const [subject] = await tx`select 1 from app.subjects where semester_id = ${id} and deleted_at is null limit 1`;
  if (subject) throw new ApiError("SEMESTER_NOT_EMPTY", 409);
}

// Môn học -----------------------------------------------------------------------

type SubjectRow = Omit<SubjectDTO, "archivedAt"> & { archivedAt: Date | null };
const subjectColumns = (tx: Tx) =>
  tx`id, semester_id as "semesterId", name, color, notes, archived_at as "archivedAt", version`;
const toSubject = (row: SubjectRow): SubjectDTO => ({ ...row, archivedAt: row.archivedAt?.toISOString() ?? null });

/** Mặc định bỏ môn đã lưu trữ. */
export async function listSubjects(tx: Tx, options: { includeArchived?: boolean } = {}): Promise<SubjectDTO[]> {
  const rows = await tx<SubjectRow[]>`
    select ${subjectColumns(tx)} from app.subjects
    where deleted_at is null and (archived_at is null or ${options.includeArchived ?? false})
    order by created_at, id`;
  return rows.map(toSubject);
}

const OVERVIEW_HOURS = 14 * 24;

/** Chỉ những môn có task hoặc có lịch trong hai tuần tới. Gọi với `snapshot`. */
export async function subjectsOverview(tx: Tx, now?: Temporal.Instant): Promise<SubjectOverviewDTO[]> {
  const [clock] = await tx<{ now: Date }[]>`select now() as now`;
  const from = now ?? Temporal.Instant.fromEpochMilliseconds(clock.now.getTime());
  const found = new Map<string, SubjectOverviewDTO>();
  const of = (subjectId: string) => {
    if (!found.has(subjectId)) found.set(subjectId, { subjectId, done: 0, total: 0, nextClass: null, nextExam: null });
    return found.get(subjectId)!;
  };
  for (const { subjectId, done, total } of await subjectProgress(tx)) Object.assign(of(subjectId), { done, total });
  // Xếp theo giờ bắt đầu, nên mục gặp trước là mục gần nhất.
  for (const { kind, subjectId, startAt, location, title } of await calendarBetween(tx, { from, to: from.add({ hours: OVERVIEW_HOURS }) }, { kinds: ["class", "exam"] })) {
    if (!subjectId || Date.parse(startAt) < from.epochMilliseconds) continue;
    const one = of(subjectId);
    if (kind === "class") one.nextClass ??= { startAt, location };
    else one.nextExam ??= { startAt, title };
  }
  return [...found.values()];
}

/** Cả môn đã lưu trữ, để liên kết cũ vẫn mở được. */
export async function getSubject(tx: Tx, id: string): Promise<SubjectDTO> {
  const [row] = await tx<SubjectRow[]>`
    select ${subjectColumns(tx)} from app.subjects where id = ${id} and deleted_at is null`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return toSubject(row);
}

export async function createSubject(tx: Tx, input: NewSubjectInput): Promise<SubjectDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const semesterId = input.newSemester
    ? await semesterNamed(locked, input.newSemester.name)
    : await existingSemester(locked, input.semesterId!);
  const [row] = await tx<SubjectRow[]>`
    insert into app.subjects (user_id, semester_id, name, color, notes)
    values (app.actor_id(), ${semesterId}, ${input.name}, ${input.color}, ${input.notes ?? null})
    returning ${subjectColumns(tx)}`;
  return toSubject(row);
}

export async function updateSubject(tx: Tx, id: string, version: number, input: SubjectPatch): Promise<SubjectDTO> {
  const locked = await beginWrite(tx, { plan: false });
  if (input.semesterId) await existingSemester(locked, input.semesterId);
  const { semesterId, name, color, notes, archived } = input;
  const [row] = await tx<SubjectRow[]>`
    update app.subjects set
      semester_id = ${semesterId ?? tx`semester_id`},
      name = ${name ?? tx`name`},
      color = ${color ?? tx`color`},
      notes = ${notes === undefined ? tx`notes` : notes},
      archived_at = ${archived === undefined ? tx`archived_at` : archived ? tx`coalesce(archived_at, now())` : null},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${subjectColumns(tx)}`;
  if (!row) throw await staleOrMissing(locked, "subjects", id);
  return toSubject(row);
}

/**
 * Chủ đề và điểm là một phần của môn nên bị xóa mềm theo, cùng `deleted_at` để sau này khôi phục được cả nhóm.
 * Task, sự kiện và lịch lặp thì vẫn còn, chỉ thôi thuộc môn đó. Liên kết này KHÔNG khôi phục được: không nơi nào lưu
 * chúng từng thuộc môn nào. Giờ trên lịch không đổi nên vẫn là `plan: false`.
 */
export async function deleteSubject(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.subjects set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "subjects", id);
  await tx`
    update app.topics set deleted_at = now(), version = version + 1, updated_at = now()
    where subject_id = ${id} and deleted_at is null`;
  await deleteSubjectGrades(locked, id);
  await detachSubjectFromGoals(locked, id); // trước detachSubject: mục tiêu giữ lại các task của môn
  await detachSubject(locked, id);
  await detachSubjectFromCalendar(locked, id);
}

/** Khóa ngoại không biết đến xóa mềm và chỉ báo lỗi chung, nên kiểm tra trước để trả lỗi đúng trường. */
async function existingSemester(tx: WriteTx, id: string): Promise<string> {
  const [semester] = await tx`select id from app.semesters where id = ${id} and deleted_at is null`;
  if (!semester) throw invalid({ semesterId: ["Không tìm thấy học kỳ này. Hãy chọn học kỳ khác."] });
  return id;
}

/** Dùng lại học kỳ cùng tên nếu đã có, để hai thiết bị cùng thêm môn đầu tiên không tạo hai học kỳ giống nhau. */
async function semesterNamed(tx: WriteTx, name: string): Promise<string> {
  const [found] = await tx`
    select id from app.semesters where name = ${name} and deleted_at is null order by created_at desc, id limit 1`;
  if (found) return found.id;
  const [created] = await tx`
    insert into app.semesters (user_id, name) values (app.actor_id(), ${name}) returning id`;
  return created.id;
}

// Chủ đề ------------------------------------------------------------------------

const topicColumns = (tx: Tx) => tx`id, subject_id as "subjectId", name, notes, version`;

export async function listTopics(tx: Tx, subjectId: string): Promise<TopicDTO[]> {
  return tx<TopicDTO[]>`
    select ${topicColumns(tx)} from app.topics
    where subject_id = ${subjectId} and deleted_at is null order by created_at, id`;
}

export async function getTopic(tx: Tx, id: string): Promise<TopicDTO> {
  const [topic] = await tx<TopicDTO[]>`
    select ${topicColumns(tx)} from app.topics where id = ${id} and deleted_at is null`;
  if (!topic) throw new ApiError("NOT_FOUND", 404);
  return topic;
}

export async function createTopic(tx: Tx, input: NewTopicInput): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  await existingSubject(locked, input.subjectId);
  const [topic] = await tx<TopicDTO[]>`
    insert into app.topics (user_id, subject_id, name, notes)
    values (app.actor_id(), ${input.subjectId}, ${input.name}, ${input.notes ?? null})
    returning ${topicColumns(tx)}`;
  return topic;
}

export async function updateTopic(tx: Tx, id: string, version: number, input: TopicPatch): Promise<TopicDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const [topic] = await tx<TopicDTO[]>`
    update app.topics set
      name = ${input.name ?? tx`name`},
      notes = ${input.notes === undefined ? tx`notes` : input.notes},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${topicColumns(tx)}`;
  if (!topic) throw await staleOrMissing(locked, "topics", id);
  return topic;
}

export async function deleteTopic(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const { count } = await tx`
    update app.topics set deleted_at = now(), version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(locked, "topics", id);
}
