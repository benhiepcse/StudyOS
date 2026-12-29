import { myHubTasks } from "@/modules/calendar/hub";
import type { RepeatRule } from "@/modules/tasks/repeat";
import { leaveBlockedDays } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { beginWrite } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import { dayRange } from "@/shared/time/range";
import { instantAt, profileZone } from "@/shared/time/zone";
import type { AvailabilityDTO, EffortDTO } from "./dto";
import { type AvailabilityPatch, type NewExceptionInput, readLimits } from "./schema";
import { merge } from "./spans";
import type { AvailabilityRule, Limits } from "./types";

// Giờ rảnh, giới hạn, và số phút còn lại của riêng mình cho task nhóm. Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu
// của người đang đăng nhập. Mọi lệnh ghi ở đây đổi điều engine dùng để xếp, nên dùng `plan: true`.

/** Giờ tạm khi người dùng chưa đặt gì, mọi ngày trong tuần. */
const DEFAULT_HOURS = [["08:00", "11:30"], ["13:30", "17:00"], ["19:00", "22:00"]] as const;
export const DEFAULT_RULES: AvailabilityRule[] = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) =>
  DEFAULT_HOURS.map(([localStart, localEnd]) => ({ weekday, localStart, localEnd, kind: "available" as const })));

/** Ngoại lệ chưa kết thúc mà một người được có. */
const MAX_EXCEPTIONS = 200;

export async function readRules(tx: Tx): Promise<{ rules: AvailabilityRule[]; usesDefault: boolean }> {
  const saved = await tx<AvailabilityRule[]>`
    select weekday, left(local_start::text, 5) as "localStart", left(local_end::text, 5) as "localEnd", kind
    from app.availability_rules order by weekday, local_start, kind`;
  return saved.length ? { rules: [...saved], usesDefault: false } : { rules: DEFAULT_RULES, usesDefault: true };
}

export async function getAvailability(tx: Tx): Promise<AvailabilityDTO> {
  const [profile] = await tx<{ settings: Record<string, unknown>; version: number }[]>`
    select settings, version from app.profiles where id = app.actor_id()`;
  if (!profile) throw new ApiError("NOT_FOUND", 404);
  const exceptions = await tx<{ id: string; kind: "available" | "busy" | "break"; startAt: Date; endAt: Date }[]>`
    select id, kind, start_at as "startAt", end_at as "endAt" from app.availability_exceptions
    where end_at > now() order by start_at, id`;
  const repeats = await tx<{ rule: RepeatRule; minutes: number }[]>`
    select repeat_rule as rule, estimated_min as minutes from app.tasks
    where repeat_rule is not null and estimated_min is not null and status <> 'completed' and deleted_at is null`;
  return {
    ...(await readRules(tx)),
    limits: readLimits(profile.settings),
    repeatWeekMin: repeats.reduce((sum, { rule, minutes }) => sum + minutes * (rule.kind === "daily" ? 7 : rule.days.length), 0),
    exceptions: exceptions.map((one) => ({ ...one, startAt: one.startAt.toISOString(), endAt: one.endAt.toISOString() })),
    version: profile.version,
  };
}

/** Đổi giờ rảnh hay giới hạn không dời phiên nào: chỉ đề xuất tạo sau đó mới theo. */
export async function updateAvailability(tx: Tx, version: number, { rules, limits }: AvailabilityPatch): Promise<AvailabilityDTO> {
  await beginWrite(tx, { plan: true });
  const settings = limits ? tx`settings || jsonb_build_object('schedule', ${tx.json(limits satisfies Limits)}::jsonb)` : tx`settings`;
  const { count } = await tx`
    update app.profiles set settings = ${settings}, version = version + 1, updated_at = now()
    where id = app.actor_id() and version = ${version}`;
  if (!count) throw new ApiError("VERSION_CONFLICT", 409);
  await dropEnded(tx);
  if (rules) {
    await tx`delete from app.availability_rules`;
    const rows = tidy(rules).map(({ weekday, localStart, localEnd, kind }) => ({ weekday, local_start: localStart, local_end: localEnd, kind }));
    if (rows.length) {
      await tx`
        insert into app.availability_rules (user_id, weekday, local_start, local_end, kind)
        select app.actor_id(), weekday, local_start, local_end, kind
        from jsonb_to_recordset(${tx.json(rows)}::jsonb) as r (weekday smallint, local_start time, local_end time, kind text)`;
    }
  }
  return getAvailability(tx);
}

const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOf = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Tách khoảng qua nửa đêm, rồi nối các khoảng cùng loại chạm nhau trong một ngày. */
export function tidy(rules: AvailabilityRule[]): AvailabilityRule[] {
  const split = rules.flatMap(({ weekday, localStart, localEnd, kind }) => {
    const from = minuteOf(localStart), to = minuteOf(localEnd);
    if (to > from) return [{ weekday, kind, from, to }];
    return [{ weekday, kind, from, to: 1440 }, { weekday: (weekday + 1) % 7, kind, from: 0, to }];
  });
  return [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => (["available", "break"] as const).flatMap((kind) =>
    merge(split.filter((one) => one.weekday === weekday && one.kind === kind))
      .map(({ from, to }) => ({ weekday, localStart: timeOf(from), localEnd: timeOf(to), kind }))));
}

/** Phiên đã có trên lịch không bị dời: Lịch chỉ ra chúng và người dùng bấm Xếp lại. Hạn của việc lặp lại do app chọn nên được dời luôn. */
export async function addException(tx: Tx, { kind, date, until, start, end }: NewExceptionInput): Promise<AvailabilityDTO> {
  const locked = await beginWrite(tx, { plan: true });
  await dropEnded(tx);
  const [{ count }] = await tx`select count(*)::int as count from app.availability_exceptions`;
  const day = Temporal.PlainDate.from(date), days = until ? day.until(until).days + 1 : 1;
  if (count + days > MAX_EXCEPTIONS) throw new ApiError("LIST_LIMIT", 409);
  const zone = await profileZone(tx);
  const whole = dayRange(day, zone);
  const startAt = start ? instantAt({ date, time: start }, zone) : new Date(whole.from.epochMilliseconds);
  const endAt = start && end ? instantAt({ date: end > start ? date : String(day.add({ days: 1 })), time: end }, zone) : new Date(whole.to.epochMilliseconds);
  // Hôm đổi giờ mùa, giờ bị bỏ qua được đẩy tới: 02:30–03:00 thành 03:30–03:00.
  if (endAt <= startAt) throw invalid({ end: ["Hôm đó đồng hồ đổi giờ nên khoảng này không có thật. Hãy chọn giờ khác."] });
  if (endAt.getTime() <= Date.now()) throw invalid({ date: ["Khoảng này đã qua. Hãy chọn ngày hoặc giờ sau bây giờ."] });
  const spans = start ? [{ startAt, endAt }] : Array.from({ length: days }, (_, i) => {
    const { from, to } = dayRange(day.add({ days: i }), zone);
    return { startAt: new Date(from.epochMilliseconds), endAt: new Date(to.epochMilliseconds) };
  });
  // Chặn lại ngày đã chặn thì không thêm dòng thứ hai: nếu có, bỏ chặn một lần sẽ chưa mở được ngày đó.
  await tx`
    insert into app.availability_exceptions (user_id, start_at, end_at, kind)
    select app.actor_id(), s.a, s.b, ${kind} from unnest(${spans.map((one) => one.startAt)}::timestamptz[], ${spans.map((one) => one.endAt)}::timestamptz[]) as s (a, b)
    where not exists (select 1 from app.availability_exceptions e where e.start_at = s.a and e.end_at = s.b and e.kind = ${kind})`;
  const moved = kind === "available" ? 0 : await leaveBlockedDays(locked);
  return { ...(await getAvailability(tx)), moved };
}

export async function deleteException(tx: Tx, id: string): Promise<AvailabilityDTO> {
  await beginWrite(tx, { plan: true });
  const { count } = await tx`delete from app.availability_exceptions where id = ${id}`;
  if (!count) throw new ApiError("NOT_FOUND", 404);
  await dropEnded(tx);
  return getAvailability(tx);
}

/** Ngoại lệ đã qua không còn tác dụng gì và không ai xem lại. */
const dropEnded = (tx: Tx) => tx`delete from app.availability_exceptions where end_at <= now()`;

// Số phút còn lại của riêng mình ---------------------------------------------------------

/** Ước lượng chung chia cho số người đang được giao; `h` là câu con `myHubTasks`. */
export const suggestedMin = (tx: Tx) => tx`(
  select ceil(h.estimated_min::numeric / count(*))::int from app.hub_assignments s where s.task_id = h.id and s.withdrawn_at is null)`;

export async function getEffort(tx: Tx, hubTaskId: string): Promise<EffortDTO> {
  const [row] = await tx<EffortDTO[]>`
    select h.id as "hubTaskId", e.remaining_min as "remainingMin", ${suggestedMin(tx)} as "suggestedMin"
    from ${myHubTasks(tx)} left join app.hub_effort e on e.hub_task_id = h.id
    where h.id = ${hubTaskId}`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/**
 * Không khóa Hub, như `createBlock`: khóa của beginWrite là đủ. Lệnh gỡ người này khỏi task phải chờ chính khóa đó rồi mới dọn
 * (follow_hub_blocks), nên nó dọn cả số vừa ghi.
 */
export async function setEffort(tx: Tx, hubTaskId: string, remainingMin: number | null): Promise<EffortDTO> {
  await beginWrite(tx, { plan: true });
  const [mine] = await tx<{ done: boolean }[]>`select h.done from ${myHubTasks(tx)} where h.id = ${hubTaskId}`;
  if (!mine) throw new ApiError("NOT_FOUND", 404);
  if (mine.done) throw new ApiError("TASK_COMPLETED", 409);
  if (remainingMin === null) await tx`delete from app.hub_effort where hub_task_id = ${hubTaskId}`;
  else {
    await tx`
      insert into app.hub_effort (user_id, hub_task_id, hub_id, remaining_min)
      select user_id, task_id, hub_id, ${remainingMin}::int from app.hub_assignments
      where task_id = ${hubTaskId} and user_id = app.actor_id() and withdrawn_at is null
      on conflict (user_id, hub_task_id) do update set remaining_min = excluded.remaining_min, updated_at = now()`;
  }
  return getEffort(tx, hubTaskId);
}
