import { hubOf, myHubTasks } from "@/modules/calendar/hub";
import type { RangeQuery } from "@/modules/calendar/schema";
import { getProfile } from "@/modules/identity/service";
import { giveBackMinutes, takeMinutes, taskStatus } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { existingSubject } from "@/shared/db/subject";
import { beginWrite, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { dayRange, minutesWithin } from "@/shared/time/range";
import { instantAt, profileZone } from "@/shared/time/zone";
import { act, type FocusAction, type FocusDTO, focusMs, progress, type Segment, settle, stoppedBy, type Timer, trim } from "./domain";
import type { FocusLink, FocusPatch, ManualFocusInput, NewFocusInput } from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập, nên câu truy vấn không lọc user_id.
//
// Đọc thì chốt đoạn đã qua đích trong bộ nhớ (settle), không ghi gì. Mỗi lệnh ghi lưu lại kết quả chốt đó trước khi làm việc
// của mình, nên database chỉ chậm hơn chứ không khác điều người dùng đã thấy.
//
// Giờ là clock_timestamp() đọc SAU khi có khóa của beginWrite, không phải now(): lệnh phải chờ sẽ mang giờ cũ và đoạn mới có
// thể chồng lên đoạn vừa đóng. Lệnh nào trừ hay trả phút của task thì takeMinutes và giveBackMinutes tự tăng plan_rev.
// Không lệnh nào ở đây khóa dòng của Hub, nên thứ tự khóa của SDD mục 13 được giữ.

type Row = Omit<Timer, "segments"> & Pick<FocusDTO, "id" | "version" | "source" | "taskId" | "hubTaskId" | "hub" | "title" | "subjectId" | "lostTask" | "appliedMin"> & {
  segments: (Segment & { id: string })[];
  now: number;
};

/** Phiên và mọi thứ cần để hiện nó. Task nhóm được đọc qua RLS: không còn trong nhóm thì không có tên. */
const read = async (tx: Tx, where: ReturnType<Tx>): Promise<Row[]> => {
  const rows = await tx<Row[]>`
    select s.id, s.version, s.source, s.mode, s.state, s.target_sec as "targetSec", s.cycle, s.applied_min as "appliedMin",
      t.id as "taskId", h.id as "hubTaskId", ${hubOf(tx, tx`h.hub_id`)} as hub, coalesce(t.title, h.title) as title,
      coalesce(t.subject_id, u.id) as "subjectId",
      case when s.task_id is not null and t.id is null then 'own' when s.hub_task_id is not null and h.id is null then 'hub' end as "lostTask",
      floor(extract(epoch from clock_timestamp()) * 1000)::bigint as now,
      (select json_agg(json_build_object('id', g.id, 'kind', g.kind,
          'startAt', (extract(epoch from g.start_at) * 1000)::bigint, 'endAt', (extract(epoch from g.end_at) * 1000)::bigint)
          order by g.start_at, g.end_at nulls last)
        from app.focus_segments g where g.session_id = s.id and g.deleted_at is null) as segments
    from app.focus_sessions s
      left join app.tasks t on t.id = s.task_id and t.deleted_at is null
      left join app.hub_tasks h on h.id = s.hub_task_id and h.deleted_at is null
      left join app.subjects u on u.id = s.subject_id and u.deleted_at is null
    where s.deleted_at is null and ${where}`;
  // Đồng hồ máy chủ có lúc lùi: không để `now` đứng trước điều đã ghi.
  return rows.map((row) => ({ ...row, now: Math.max(row.now, ...row.segments.map(({ startAt, endAt }) => endAt ?? startAt)) }));
};

const iso = (ms: number) => new Date(ms).toISOString();
const seconds = (ms: number) => Math.floor(ms / 1000);

function toFocus(row: Row): FocusDTO {
  const { now, segments: _, ...rest } = row, timer = settle(row, now);
  const open = timer.state === "running" ? timer.segments.at(-1)! : null;
  const { phase, leftMs, round } = progress(timer);
  const endsAt = open && leftMs !== null ? open.startAt + leftMs : null;
  return {
    ...rest,
    state: timer.state,
    now: iso(now),
    phase,
    round,
    phaseEndsAt: endsAt === null ? null : iso(endsAt),
    leftSec: leftMs === null ? null : Math.ceil((endsAt === null ? leftMs : endsAt - now) / 1000),
    focusSec: seconds(focusMs(timer.segments, now)),
    stoppedBy: stoppedBy(timer),
    startedAt: iso(timer.segments[0].startAt),
    endedAt: timer.state === "done" ? iso(timer.segments.at(-1)!.endAt!) : null,
    segments: timer.segments.map(({ kind, startAt, endAt }) => ({ kind, startAt: iso(startAt), endAt: endAt === null ? null : iso(endAt) })),
  };
}

const openSession = async (tx: Tx): Promise<Row | undefined> => (await read(tx, tx`s.state <> 'done'`))[0];
const byId = async (tx: Tx, id: string): Promise<Row> => {
  const [row] = await read(tx, tx`s.id = ${id}`);
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
};
const sessionAt = async (tx: WriteTx, id: string, version: number): Promise<Row> => {
  const row = await byId(tx, id);
  if (row.version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  return row;
};

// Đọc ---------------------------------------------------------------------------

/** Phiên đang chạy hoặc đang dừng, hoặc null. */
export async function currentFocus(tx: Tx): Promise<FocusDTO | null> {
  const row = await openSession(tx);
  return row ? toFocus(row) : null;
}

export type FocusList = { sessions: FocusDTO[]; days: { date: string; focusSec: number }[] };

/**
 * Phiên đã xong chạm vào các ngày `from` đến `to` (tính cả hai) theo múi giờ hồ sơ, mới nhất trước. `days` là giờ học của từng
 * ngày; phiên qua nửa đêm được chia đúng ngày. Phiên chưa kết thúc không có ở đây: nó ở `currentFocus`.
 */
export async function listFocus(tx: Tx, { from, to }: RangeQuery): Promise<FocusList> {
  const zone = await profileZone(tx), last = Temporal.PlainDate.from(to);
  const dates: Temporal.PlainDate[] = [];
  for (let date = Temporal.PlainDate.from(from); Temporal.PlainDate.compare(date, last) <= 0; date = date.add({ days: 1 })) dates.push(date);
  const ranges = dates.map((date) => dayRange(date, zone));
  // Một đoạn dài tối đa 24 giờ (0015_focus.sql), nên chặn dưới start_at không bỏ sót đoạn nào.
  const rows = await read(tx, tx`s.state = 'done' and s.id in (
    select g.session_id from app.focus_segments g where g.deleted_at is null and g.kind = 'focus'
      and g.start_at > ${ranges[0].from.subtract({ hours: 24 }).toString()} and g.start_at < ${ranges.at(-1)!.to.toString()}
      and g.end_at > ${ranges[0].from.toString()})`);
  const sessions = rows.map(toFocus).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const studied = sessions.flatMap(({ segments }) => segments.filter(({ kind }) => kind === "focus"));
  return {
    sessions,
    days: dates.map((date, i) => ({
      date: date.toString(),
      focusSec: Math.floor(studied.reduce((sum, { startAt, endAt }) => sum + minutesWithin({ startAt, endAt: endAt! }, ranges[i]), 0) * 60),
    })),
  };
}

export type HubChoice = { id: string; title: string; dueAt: string | null; hub: string };

/** Task nhóm mà phần của mình chưa xong, để chọn việc cho phiên. Hạn gần nhất trước. */
export async function listHubChoices(tx: Tx): Promise<HubChoice[]> {
  const rows = await tx<(Omit<HubChoice, "dueAt"> & { dueAt: Date | null })[]>`
    select h.id, h.title, h.due_at as "dueAt", h.hub ->> 'name' as hub from ${myHubTasks(tx)}
    where not h.done order by h.due_at nulls last, h.created_at desc, h.id limit 200`;
  return rows.map((row) => ({ ...row, dueAt: row.dueAt?.toISOString() ?? null }));
}

// Ghi ---------------------------------------------------------------------------

/** Kiểm tra thứ được gắn, trả ba cột. `keep`: task nhóm đang gắn sẵn, giữ lại được dù không còn được giao. */
async function linkColumns(tx: WriteTx, { taskId, hubTaskId, subjectId }: FocusLink, keep?: string | null) {
  if (taskId && !(await taskStatus(tx, taskId))) throw invalid({ taskId: ["Không tìm thấy task này. Hãy chọn task khác."] });
  if (hubTaskId && hubTaskId !== keep) {
    const [mine] = await tx`select 1 from ${myHubTasks(tx)} where h.id = ${hubTaskId}`;
    if (!mine) throw invalid({ hubTaskId: ["Bạn không được giao task này, hoặc task không còn. Hãy chọn task khác."] });
  }
  if (subjectId) await existingSubject(tx, subjectId);
  return { task_id: taskId ?? null, hub_task_id: hubTaskId ?? null, subject_id: subjectId ?? null };
}

/** Lưu các đoạn đã đổi so với `row`. Đoạn đóng trước, đoạn mới sau, vì hai đoạn không được chồng nhau lúc nào. */
async function saveSegments(tx: WriteTx, row: Row, segments: Segment[]): Promise<void> {
  const kept = new Map(segments.filter(({ id }) => id).map((segment) => [segment.id, segment]));
  for (const old of row.segments) {
    const next = kept.get(old.id);
    if (!next) await tx`update app.focus_segments set deleted_at = now() where id = ${old.id}`;
    else if (next.endAt !== old.endAt) await tx`update app.focus_segments set end_at = ${iso(next.endAt!)} where id = ${old.id}`;
  }
  for (const { id, kind, startAt, endAt } of segments) if (!id) await addSegment(tx, row.id, kind, startAt, endAt);
}

const addSegment = (tx: WriteTx, session: string, kind: string, startAt: number, endAt: number | null) => tx`
  insert into app.focus_segments (session_id, user_id, kind, start_at, end_at)
  values (${session}, app.actor_id(), ${kind}, ${iso(startAt)}, ${endAt === null ? null : iso(endAt)})`;

/** Xóa mềm cả các đoạn, để giờ đó ghi lại được. */
async function remove(tx: WriteTx, id: string): Promise<void> {
  await tx`update app.focus_segments set deleted_at = now() where session_id = ${id} and deleted_at is null`;
  await tx`
    update app.focus_sessions set state = 'done', deleted_at = now(), version = version + 1, updated_at = now() where id = ${id}`;
}

/** Đang có phiên khác, kể cả phiên đang dừng, thì 409 kèm phiên đó. Khóa của beginWrite xếp hai lệnh bắt đầu lần lượt. */
export async function startFocus(tx: Tx, { mode, targetMin, ...link }: NewFocusInput): Promise<FocusDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const running = await openSession(tx);
  if (running) throw new ApiError("FOCUS_RUNNING", 409, { session: toFocus(running) });
  const cycle = mode === "pomodoro" ? (await getProfile(tx)).pomodoro : null;
  const columns = await linkColumns(locked, link);
  const [{ id, now }] = await tx`
    insert into app.focus_sessions (user_id, mode, target_sec, cycle, task_id, hub_task_id, subject_id)
    values (app.actor_id(), ${mode}, ${targetMin ? targetMin * 60 : null}, ${cycle && tx.json(cycle)},
      ${columns.task_id}, ${columns.hub_task_id}, ${columns.subject_id})
    returning id, floor(extract(epoch from clock_timestamp()) * 1000)::bigint as now`;
  await addSegment(locked, id, "focus", now, null).catch(overlapError);
  return toFocus(await byId(tx, id));
}

/** null: phiên không được lưu, vì đã hủy hoặc chưa đủ 1 phút. */
export async function actOnFocus(tx: Tx, id: string, version: number, action: FocusAction): Promise<FocusDTO | null> {
  const locked = await beginWrite(tx, { plan: false });
  const row = await sessionAt(locked, id, version);
  if (row.state === "done") throw new ApiError("INVALID_TRANSITION", 409);
  const next = action === "cancel" ? row : act(settle(row, row.now), action, row.now);
  if (!next) throw new ApiError("INVALID_TRANSITION", 409);
  const minutes = Math.floor(focusMs(next.segments, row.now) / 60_000);
  if (action === "cancel" || (next.state === "done" && minutes < 1)) {
    await remove(locked, id);
    return null;
  }

  await saveSegments(locked, row, next.segments);
  const applied = next.state === "done" && row.taskId ? await takeMinutes(locked, row.taskId, minutes) : 0;
  await tx`
    update app.focus_sessions set state = ${next.state}, applied_min = ${applied}, version = version + 1, updated_at = now()
    where id = ${id}`;
  return toFocus(await byId(tx, id));
}

/** "Ghi giờ đã học". Trừ vào task như một phiên vừa kết thúc. */
export async function addManualFocus(tx: Tx, { date, time, minutes, ...link }: ManualFocusInput): Promise<FocusDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const start = instantAt({ date, time }, await profileZone(tx)).getTime(), end = start + minutes * 60_000;
  const [{ now }] = await tx`select floor(extract(epoch from clock_timestamp()) * 1000)::bigint as now`;
  if (end > now) throw invalid({ minutes: ["Giờ học phải kết thúc trước lúc này."] });
  // Đoạn đang mở trong database kéo dài vô tận; chốt lại để giờ sau đích của nó không bị coi là đã học.
  const open = await openSession(tx);
  if (open) {
    const { state, segments } = settle(open, open.now);
    await saveSegments(locked, open, segments);
    if (state !== open.state) await tx`update app.focus_sessions set state = ${state}, updated_at = now() where id = ${open.id}`;
  }
  const columns = await linkColumns(locked, link);
  const applied = columns.task_id ? await takeMinutes(locked, columns.task_id, minutes) : 0;
  const [{ id }] = await tx`
    insert into app.focus_sessions (user_id, mode, state, source, applied_min, task_id, hub_task_id, subject_id)
    values (app.actor_id(), 'stopwatch', 'done', 'manual', ${applied}, ${columns.task_id}, ${columns.hub_task_id}, ${columns.subject_id})
    returning id`;
  await addSegment(locked, id, "focus", start, end).catch(overlapError);
  return toFocus(await byId(tx, id));
}

/** Chỉ phiên đã xong. Bớt phút thì trả phần trừ dư; đổi sang task khác thì trả hết cho task cũ rồi trừ vào task mới. */
export async function editFocus(tx: Tx, id: string, version: number, { minutes, ...link }: FocusPatch): Promise<FocusDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const row = await sessionAt(locked, id, version);
  if (row.state !== "done") throw new ApiError("INVALID_TRANSITION", 409);
  const had = Math.floor(focusMs(row.segments, row.now) / 60_000), total = minutes ?? had;
  if (total > had) throw invalid({ minutes: [`Phiên này có ${had} phút. Chỉ bớt được, không thêm được.`] });
  if (total < had) await saveSegments(locked, row, trim(row.segments, total));

  // Mã đã lưu, không phải mã đọc được: task đã xóa vẫn phải được trả đúng số phút.
  const [old] = await tx`select task_id, hub_task_id, subject_id from app.focus_sessions where id = ${id}`;
  const relink = Object.values(link).some((value) => value !== undefined);
  const next = relink ? await linkColumns(locked, link, old.hub_task_id) : old;
  let applied = row.appliedMin;
  if (next.task_id !== old.task_id) {
    await giveBackMinutes(locked, old.task_id, applied);
    applied = next.task_id ? await takeMinutes(locked, next.task_id, total) : 0;
  } else if (applied > total) {
    await giveBackMinutes(locked, old.task_id, applied - total);
    applied = total;
  }
  await tx`
    update app.focus_sessions set task_id = ${next.task_id}, hub_task_id = ${next.hub_task_id}, subject_id = ${next.subject_id},
      applied_min = ${applied}, version = version + 1, updated_at = now()
    where id = ${id}`;
  return toFocus(await byId(tx, id));
}

/** Chỉ phiên đã xong; phiên đang mở thì hủy. */
export async function deleteFocus(tx: Tx, id: string, version: number): Promise<void> {
  const locked = await beginWrite(tx, { plan: false });
  const row = await sessionAt(locked, id, version);
  if (row.state !== "done") throw new ApiError("INVALID_TRANSITION", 409);
  const [{ task_id }] = await tx`select task_id from app.focus_sessions where id = ${id}`;
  await giveBackMinutes(locked, task_id, row.appliedMin);
  await remove(locked, id);
}

function overlapError(error: unknown): never {
  const overlap = (error as { constraint_name?: string }).constraint_name === "focus_segments_no_overlap";
  throw overlap ? new ApiError("FOCUS_OVERLAP", 409) : error;
}
