import type postgres from "postgres";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { instantAt, profileZone } from "@/shared/time/zone";
import type { Clash, Slot } from "./domain";
import { clashesOf, exceptionsJson, occurrenceSlot, seriesColumns } from "./fixed";
import type { NewSeriesInput, SeriesDelete, SeriesEdit } from "./schema";
import {
  carryExceptions,
  changeRule,
  expandSeries,
  firstSession,
  isSession,
  MAX_SESSION_HOURS,
  ruleProblem,
  type Series,
  type SeriesException,
  sessionTimes,
} from "./series";

// Lịch lặp. Hàm nhận `tx` từ withActor, RLS lọc theo người dùng. Mọi lệnh ghi đều đổi lịch nên dùng `plan: true`.
//
// `version` của quy tắc tăng ở MỌI lệnh sửa, kể cả lệnh chỉ đụng tới một buổi: ngoại lệ là một phần của quy tắc, và
// hai thiết bị cùng sửa một lịch phải thấy nhau.

/**
 * `series`: quy tắc sau khi lưu; sau khi tách là quy tắc mới, và `startDate` cho biết thay đổi có hiệu lực từ đâu.
 * `droppedExceptions`: số buổi đã dời hoặc đã hủy bị bỏ vì quy tắc mới không còn buổi đó, để báo người dùng.
 */
export type SeriesEditResult = { seriesId: string; series: Series; droppedExceptions: number; warnings: Clash[] };
export type SeriesDeleteResult = { seriesId: string; droppedExceptions: number };

type Stored = { series: Series; exceptions: SeriesException[] };

// Đọc ---------------------------------------------------------------------------

/** Mọi quy tắc còn sống, xếp theo thứ (thứ Hai trước) rồi theo giờ. */
export async function listSeries(tx: Tx): Promise<Series[]> {
  return tx<Series[]>`
    select ${seriesColumns(tx)} from app.event_series
    where deleted_at is null order by (weekday + 6) % 7, local_start, start_date, id`;
}

/** Kèm các buổi đã dời, đã hủy hoặc đổi địa điểm, để màn hình liệt kê và khôi phục được buổi đã hủy. */
export async function getSeries(tx: Tx, id: string): Promise<Series & { exceptions: SeriesException[] }> {
  const { series, exceptions } = await stored(tx, id);
  return { ...series, exceptions };
}

async function stored(tx: Tx, id: string): Promise<Stored> {
  const [row] = await tx<(Series & { exceptions: SeriesException[] })[]>`
    select ${seriesColumns(tx)}, (
      select ${exceptionsJson(tx)} from app.event_series_exceptions where series_id = s.id and deleted_at is null
    ) as exceptions
    from app.event_series s where id = ${id} and deleted_at is null`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  const { exceptions, ...series } = row;
  return { series, exceptions };
}

/** Quy tắc đúng phiên bản mà người dùng đang sửa, hoặc lỗi 409 hay 404. */
async function storedAt(tx: WriteTx, id: string, version: number): Promise<Stored> {
  const found = await stored(tx, id);
  if (found.series.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  return found;
}

// Tạo ---------------------------------------------------------------------------

/** Nhiều buổi mỗi tuần của một môn: mỗi buổi là một quy tắc. Lưu được tất cả hoặc không lưu gì. */
export async function createSeries(tx: Tx, input: NewSeriesInput): Promise<{ series: Series[]; warnings: Clash[] }> {
  const write = await beginWrite(tx, { plan: true });
  const { title, kind, subjectId = null, notes = null } = input;
  if (subjectId) await existingSubject(write, subjectId);
  const timezone = await profileZone(tx);
  const series: Series[] = [];
  for (const { location = null, ...rule } of input.sessions) {
    series.push(await insertSeries(write, { ...rule, timezone, title, kind, subjectId, location, notes }));
  }
  return { series, warnings: await clashesOf(tx, series.flatMap((item) => slotsOf(item, []))) };
}

async function insertSeries(tx: WriteTx, item: Omit<Series, "id" | "version">): Promise<Series> {
  const [row] = await tx<Series[]>`
    insert into app.event_series (user_id, subject_id, kind, title, weekday, local_start, local_end, timezone, start_date,
      end_date, interval_weeks, location, notes)
    values (app.actor_id(), ${item.subjectId}, ${item.kind}, ${item.title}, ${item.weekday}, ${item.localStart},
      ${item.localEnd}, ${item.timezone}, ${item.startDate}, ${item.endDate}, ${item.intervalWeeks}, ${item.location},
      ${item.notes})
    returning ${seriesColumns(tx)}`;
  return row;
}

const slotsOf = (series: Series, exceptions: SeriesException[]): Slot[] =>
  expandSeries(series, exceptions).map((item) => occurrenceSlot(item, series.title));

// Sửa ---------------------------------------------------------------------------

/**
 * - `one`: ghi một ngoại lệ. Gửi giờ cho buổi đã hủy là khôi phục nó.
 * - `following`: quy tắc cũ kết thúc trước buổi này, quy tắc mới bắt đầu từ nó và nhận các ngoại lệ về sau.
 *   Tại buổi đầu tiên thì sửa thẳng quy tắc, vì phần trước đó rỗng.
 * - `all`: sửa thẳng quy tắc.
 */
export async function editSeries(tx: Tx, id: string, edit: SeriesEdit & { version: number }): Promise<SeriesEditResult> {
  const write = await beginWrite(tx, { plan: true });
  const { series, exceptions } = await storedAt(write, id, edit.version);
  if (edit.scope === "one") return editOne(write, series, exceptions, edit);

  const from = edit.scope === "following" ? edit.occurrenceDate : undefined;
  if (from) checkSession(series, from);
  const { patch } = edit;
  if (patch.subjectId) await existingSubject(write, patch.subjectId, "patch.subjectId");
  const [{ weekStart }] = await tx`select week_start as "weekStart" from app.profiles where id = app.actor_id()`;
  const next: Series = { ...series, ...patch, ...changeRule(series, patch, weekStart, from) };
  const problem = ruleProblem(next);
  if (problem) throw invalid({ [`patch.${problem.field}`]: [problem.message] });

  const splits = from !== undefined && from !== firstSession(series);
  if (splits) await endBefore(write, id, edit.version, from);
  const saved = splits ? await insertSeries(write, next) : await replaceSeries(write, id, edit.version, next);
  const affected = splits ? exceptions.filter((item) => item.occurrenceDate >= from) : exceptions;
  const { kept, dropped } = carryExceptions(series, next, affected, from);
  await dropExceptions(write, id, dropped);
  await moveExceptions(write, id, saved.id, kept);
  return {
    seriesId: saved.id,
    series: saved,
    droppedExceptions: dropped.length,
    warnings: await clashesOf(tx, slotsOf(saved, kept)),
  };
}

async function editOne(
  tx: WriteTx,
  series: Series,
  exceptions: SeriesException[],
  { occurrenceDate, patch, version }: Extract<SeriesEdit, { scope: "one" }> & { version: number },
): Promise<SeriesEditResult> {
  checkSession(series, occurrenceDate);
  const before = exceptions.find((item) => item.occurrenceDate === occurrenceDate);
  if (before?.action === "cancelled" && !patch.start && !patch.end) {
    throw invalid({ "patch.start": ["Buổi này đã bị hủy. Chọn giờ để khôi phục."] });
  }
  const current = before?.action === "moved" ? before : sessionTimes(series, occurrenceDate);
  // Theo múi giờ của quy tắc, như mọi buổi khác của nó.
  const startAt = patch.start ? instantAt(patch.start, series.timezone) : new Date(current.startAt!);
  const endAt = patch.end ? instantAt(patch.end, series.timezone) : new Date(current.endAt!);
  if (patch.start || patch.end) {
    const length = endAt.getTime() - startAt.getTime();
    if (length <= 0) throw invalid({ "patch.end": ["Giờ kết thúc phải sau giờ bắt đầu."] });
    if (length > MAX_SESSION_HOURS * 3_600_000) {
      throw invalid({ "patch.end": [`Mỗi buổi dài tối đa ${MAX_SESSION_HOURS} giờ.`] });
    }
  }
  // Địa điểm giống quy tắc thì lưu null, để sau này đổi địa điểm của cả lịch thì buổi này cũng đổi theo.
  const location =
    patch.location === undefined ? (before?.location ?? null)
    : patch.location === series.location ? null
    : (patch.location ?? "");
  await bumpSeries(tx, series.id, version);
  const exception: SeriesException = {
    occurrenceDate, action: "moved", startAt: startAt.toISOString(), endAt: endAt.toISOString(), location,
  };
  await saveException(tx, series.id, exception);
  const slots = slotsOf(series, [exception]).filter((slot) => slot.ref.endsWith(`:${occurrenceDate}`));
  const saved = { ...series, version: version + 1 };
  return { seriesId: series.id, series: saved, droppedExceptions: 0, warnings: await clashesOf(tx, slots) };
}

// Xóa ---------------------------------------------------------------------------

/** `one` hủy buổi đó, `following` kết thúc quy tắc trước buổi đó, `all` xóa cả lịch. */
export async function deleteSeries(
  tx: Tx,
  id: string,
  { version, ...target }: SeriesDelete & { version: number },
): Promise<SeriesDeleteResult> {
  const write = await beginWrite(tx, { plan: true });
  const { series, exceptions } = await storedAt(write, id, version);
  if (target.scope !== "all") checkSession(series, target.occurrenceDate);
  if (target.scope === "one") {
    await bumpSeries(write, id, version);
    await saveException(write, id, {
      occurrenceDate: target.occurrenceDate, action: "cancelled", startAt: null, endAt: null, location: null,
    });
    return { seriesId: id, droppedExceptions: 0 };
  }
  // Từ buổi đầu tiên trở đi là tất cả: không để lại quy tắc rỗng.
  const from = target.scope === "following" && target.occurrenceDate !== firstSession(series) ? target.occurrenceDate : "";
  if (from) await endBefore(write, id, version, from);
  else {
    const { count } = await tx`
      update app.event_series set deleted_at = now(), version = version + 1, updated_at = now()
      where id = ${id} and version = ${version} and deleted_at is null`;
    if (!count) throw await staleOrMissing(tx, "event_series", id);
  }
  const dropped = exceptions.map((item) => item.occurrenceDate).filter((date) => date >= from);
  await dropExceptions(write, id, dropped);
  return { seriesId: id, droppedExceptions: dropped.length };
}

// Câu ghi -----------------------------------------------------------------------

function checkSession(series: Series, date: string): void {
  if (!isSession(series, date)) throw invalid({ occurrenceDate: ["Lịch này không có buổi nào vào ngày đó."] });
}

async function bumpSeries(tx: WriteTx, id: string, version: number): Promise<void> {
  const { count } = await tx`
    update app.event_series set version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "event_series", id);
}

/** Buổi dời của những ngày trước `date` vẫn thuộc quy tắc cũ, kể cả khi đã dời ra sau `date`. */
async function endBefore(tx: WriteTx, id: string, version: number, date: string): Promise<void> {
  const { count } = await tx`
    update app.event_series set end_date = ${date}::date - 1, version = version + 1, updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "event_series", id);
}

async function replaceSeries(tx: WriteTx, id: string, version: number, next: Series): Promise<Series> {
  const [row] = await tx<Series[]>`
    update app.event_series set
      subject_id = ${next.subjectId},
      kind = ${next.kind},
      title = ${next.title},
      weekday = ${next.weekday},
      local_start = ${next.localStart},
      local_end = ${next.localEnd},
      start_date = ${next.startDate},
      end_date = ${next.endDate},
      interval_weeks = ${next.intervalWeeks},
      location = ${next.location},
      notes = ${next.notes},
      version = version + 1,
      updated_at = now()
    where id = ${id} and version = ${version} and deleted_at is null
    returning ${seriesColumns(tx)}`;
  if (!row) throw await staleOrMissing(tx, "event_series", id);
  return row;
}

/** Ghi đè ngoại lệ cũ của buổi đó, kể cả cái đã bị bỏ trước đây. */
async function saveException(tx: WriteTx, seriesId: string, item: SeriesException): Promise<void> {
  await tx`
    insert into app.event_series_exceptions (series_id, occurrence_date, user_id, action, start_at, end_at, location)
    values (${seriesId}, ${item.occurrenceDate}, app.actor_id(), ${item.action}, ${item.startAt}, ${item.endAt},
      ${item.location})
    on conflict (series_id, occurrence_date) do update set
      action = excluded.action, start_at = excluded.start_at, end_at = excluded.end_at, location = excluded.location,
      updated_at = now(), deleted_at = null`;
}

async function dropExceptions(tx: WriteTx, seriesId: string, dates: string[]): Promise<void> {
  if (!dates.length) return;
  await tx`
    update app.event_series_exceptions set deleted_at = now(), updated_at = now()
    where series_id = ${seriesId} and deleted_at is null
      and occurrence_date in (select value::date from jsonb_array_elements_text(${tx.json(dates)}))`;
}

/** Ghi lại các ngoại lệ còn dùng, và chuyển chúng sang quy tắc `to`. */
async function moveExceptions(tx: WriteTx, from: string, to: string, kept: SeriesException[]): Promise<void> {
  if (!kept.length) return;
  await tx`
    update app.event_series_exceptions e set
      series_id = ${to}, start_at = k."startAt", end_at = k."endAt", location = k.location, updated_at = now()
    from jsonb_to_recordset(${tx.json(kept as postgres.JSONValue)})
      as k("occurrenceDate" date, "startAt" timestamptz, "endAt" timestamptz, location text)
    where e.series_id = ${from} and e.occurrence_date = k."occurrenceDate" and e.deleted_at is null`;
}
