import { calendarBetween } from "@/modules/calendar/projection";
import { myHubTasks } from "@/modules/calendar/hub";
import type { Tx } from "@/shared/db/client";
import { invalid } from "@/shared/http/errors";
import { dayRange, minutesWithin, type TimeRange, weekRange } from "@/shared/time/range";
import type { InsightsQuery } from "./schema";

// Thống kê của riêng người gọi, tính lại mỗi lần đọc. RLS chỉ cho thấy dữ liệu của họ; myHubTasks chỉ gồm việc được giao cho họ.
// Giờ học thật chỉ tính phiên đã kết thúc: phiên đang mở chưa chắc được lưu.

export type InsightsDTO = {
  period: "week" | "day";
  /** Ngày đầu và ngày cuối, tính cả hai. */
  from: string;
  to: string;
  today: string;
  /** Kỳ có hôm nay. */
  running: boolean;
  days: { date: string; studiedMin: number; classMin: number; blockMin: number }[];
  studiedMin: number;
  /** Kỳ trước. Kỳ đang diễn ra thì chỉ lấy cùng số ngày đầu của kỳ trước. */
  previous: { studiedMin: number; days: number };
  /** Nhiều giờ nhất trước. `id` null: không thuộc môn nào, hoặc môn đã xóa. */
  subjects: { id: string | null; name: string | null; color: string | null; studiedMin: number }[];
  /** Việc đến hạn trong kỳ. Tỉ lệ từ 0 đến 1; null khi không có việc nào đến hạn. */
  due: { total: number; done: number; onTime: number; doneRate: number | null; onTimeRate: number | null };
  /** Việc quá hạn chưa xong lúc hết kỳ, hoặc lúc này nếu kỳ chưa hết: trễ dưới 3 ngày, 3 đến 7 ngày, trên 7 ngày. */
  backlog: { under3: number; upTo7: number; over7: number };
};

const minutes = (seconds: number) => Math.floor(seconds / 60);

/** Số giây học thật của từng môn trong từng khoảng. Đoạn chạm nhiều khoảng được chia đúng phần, nên qua nửa đêm không đếm hai lần. */
export async function studiedSeconds(tx: Tx, ranges: TimeRange[]): Promise<{ range: number; subjectId: string | null; seconds: number }[]> {
  const from = ranges.map((range) => range.from.toString()), to = ranges.map((range) => range.to.toString());
  // Một đoạn dài tối đa 24 giờ (0015_focus.sql). Task đã xóa vẫn cho biết giờ đó là của môn nào.
  return tx`
    select (r.ordinality - 1)::int as range, u.id as "subjectId",
      sum(extract(epoch from least(g.end_at, r.to_at) - greatest(g.start_at, r.from_at)))::float8 as seconds
    from unnest(${from}::timestamptz[], ${to}::timestamptz[]) with ordinality as r(from_at, to_at, ordinality)
      join app.focus_segments g on g.kind = 'focus' and g.deleted_at is null
        and g.start_at > r.from_at - interval '24 hours' and g.start_at < r.to_at and g.end_at > r.from_at
      join app.focus_sessions s on s.id = g.session_id and s.state = 'done' and s.deleted_at is null
      left join app.tasks t on t.id = s.task_id
      left join app.subjects u on u.id = coalesce(t.subject_id, s.subject_id) and u.deleted_at is null
    group by 1, 2`;
}

/** Số phút học thật trong từng khoảng. */
export async function studiedMinutes(tx: Tx, ranges: TimeRange[]): Promise<number[]> {
  const rows = await studiedSeconds(tx, ranges);
  return ranges.map((_, i) => minutes(rows.reduce((sum, { range, seconds }) => (range === i ? sum + seconds : sum), 0)));
}

/** Gọi trong withActor với `snapshot`. `now` để test đặt giờ; mặc định là giờ của database. */
export async function getInsights(tx: Tx, { period, date }: InsightsQuery, now?: Temporal.Instant): Promise<InsightsDTO> {
  const [profile] = await tx<{ timezone: string; weekStart: number; now: Date }[]>`
    select timezone, week_start as "weekStart", now() as now from app.profiles where id = app.actor_id()`;
  const { timezone, weekStart } = profile, moment = now ?? Temporal.Instant.fromEpochMilliseconds(profile.now.getTime());
  const today = moment.toZonedDateTimeISO(timezone).toPlainDate(), asked = date ? Temporal.PlainDate.from(date) : today;
  const span = period === "day" ? dayRange(asked, timezone) : weekRange(asked, timezone, weekStart);
  if (Temporal.Instant.compare(span.from, moment) > 0) throw invalid({ date: ["Chọn một kỳ đã bắt đầu."] });

  const length = period === "day" ? 1 : 7, first = span.from.toZonedDateTimeISO(timezone).toPlainDate();
  const days = Array.from({ length }, (_, i) => first.add({ days: i })), ranges = days.map((day) => dayRange(day, timezone));
  const running = Temporal.Instant.compare(moment, span.to) < 0;
  const compared = running ? first.until(today).days + 1 : length, before = first.subtract({ days: length });
  const previous: TimeRange = { from: dayRange(before, timezone).from, to: dayRange(before.add({ days: compared - 1 }), timezone).to };

  const studied = await studiedSeconds(tx, ranges);
  const total = (rows: typeof studied) => minutes(rows.reduce((sum, { seconds }) => sum + seconds, 0));
  const names = await tx<{ id: string; name: string; color: string }[]>`select id, name, color from app.subjects where deleted_at is null`;
  const subjects = [...new Set(studied.map(({ subjectId }) => subjectId))].map((id) => {
    const subject = names.find((one) => one.id === id);
    return { id, name: subject?.name ?? null, color: subject?.color ?? null, studiedMin: total(studied.filter(({ subjectId }) => subjectId === id)) };
  }).filter(({ studiedMin }) => studiedMin > 0).sort((a, b) => b.studiedMin - a.studiedMin || (a.name ?? "").localeCompare(b.name ?? "", "vi"));

  const items = await calendarBetween(tx, span, { kinds: ["class", "block"] });
  const planned = (kind: string, day: TimeRange) => Math.round(
    items.reduce((sum, item) => (item.kind === kind ? sum + minutesWithin({ startAt: item.startAt, endAt: item.endAt! }, day) : sum), 0));

  const { total: due, done, onTime, ...backlog } = await dueWork(tx, span, running ? moment : span.to);
  return {
    period, from: first.toString(), to: days.at(-1)!.toString(), today: today.toString(), running,
    days: days.map((day, i) => ({ date: day.toString(), studiedMin: total(studied.filter(({ range }) => range === i)), classMin: planned("class", ranges[i]), blockMin: planned("block", ranges[i]) })),
    studiedMin: total(studied),
    previous: { studiedMin: (await studiedMinutes(tx, [previous]))[0], days: compared },
    subjects,
    due: { total: due, done, onTime, doneRate: due ? done / due : null, onTimeRate: due ? onTime / due : null },
    backlog,
  };
}

/**
 * Việc đến hạn trong `span`, và việc quá hạn chưa xong lúc `end`. Việc xong sau `end` thì lúc đó vẫn còn tồn đọng.
 * Phần của mình trong task nhóm xong lúc nào chỉ có trong nhật ký: tự đánh dấu, hoặc kéo task sang Xong.
 */
async function dueWork(tx: Tx, span: TimeRange, end: Temporal.Instant) {
  const at = end.toString();
  const [counts] = await tx<[{ total: number; done: number; onTime: number; under3: number; upTo7: number; over7: number }]>`
    with work as (
      select t.due_at, t.status = 'completed' as done, t.completed_at as done_at
      from app.tasks t where t.deleted_at is null and t.due_at < ${span.to.toString()}
      union all
      select h.due_at, h.done, coalesce(l.at, h.due_at)
      from ${myHubTasks(tx)} left join lateral (
        select max(l.created_at) as at from app.activity_logs l
        where h.done and l.hub_id = (h.hub ->> 'id')::uuid and l.resource_id = h.id and l.actor_id = app.actor_id()
          and (l.diff -> 'part' ->> 'to' = 'true' or l.diff -> 'status' ->> 'to' = 'done')
      ) l on true
      where h.due_at < ${span.to.toString()}
    ), late as (
      select extract(epoch from ${at}::timestamptz - due_at) / 86400 as days
      from work where due_at < ${at} and (not done or done_at >= ${at})
    )
    select
      (select count(*) from work where due_at >= ${span.from.toString()})::int as total,
      (select count(*) from work where due_at >= ${span.from.toString()} and done)::int as done,
      (select count(*) from work where due_at >= ${span.from.toString()} and done and done_at <= due_at)::int as "onTime",
      (select count(*) from late where days < 3)::int as under3,
      (select count(*) from late where days between 3 and 7)::int as "upTo7",
      (select count(*) from late where days > 7)::int as over7`;
  return counts;
}
