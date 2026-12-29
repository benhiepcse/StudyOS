import { type CalendarItem, touches } from "@/modules/calendar/domain";
import { calendarBetween } from "@/modules/calendar/projection";
import type { ExamDTO } from "@/modules/exams/domain";
import { listExams } from "@/modules/exams/service";
import { studiedMinutes } from "@/modules/insights/service";
import type { TaskDTO } from "@/modules/tasks/domain";
import { dueSummary, subjectProgress } from "@/modules/tasks/service";
import type { Tx } from "@/shared/db/client";
import { dayRange, minutesWithin, weekRange } from "@/shared/time/range";

/** Số task sắp đến hạn được liệt kê. */
const UPCOMING_LIMIT = 5;
/** "Sắp đến hạn" là từ lúc này đến hết ngày thứ 7 sau hôm nay. */
const UPCOMING_DAYS = 7;
/** Số kỳ thi sắp tới được liệt kê. */
const EXAM_LIMIT = 3;

export type DashboardDTO = {
  /** Task có hạn trong hôm nay: đã xong trên tổng số. */
  today: { done: number; total: number };
  /** Năm task chưa xong gần hạn nhất trong 7 ngày tới. `upcomingCount` đếm đủ, kể cả task không liệt kê. */
  upcomingDeadlines: TaskDTO[];
  upcomingCount: number;
  /** Task chưa xong mà hạn đã qua. */
  overdueCount: number;
  /** Task có hạn trong tuần này. `rate` từ 0 đến 1; null khi tuần này không có task nào đến hạn. */
  week: { done: number; total: number; rate: number | null };
  /** Sự kiện, buổi học và phiên của hôm nay. Hạn chót nằm ở các phần trên. */
  schedule: CalendarItem[];
  /** Bảy ngày của tuần này: số phút buổi học và phiên làm việc đã xếp trên lịch, và số phút học thật theo đồng hồ. */
  days: { date: string; classMin: number; blockMin: number; studiedMin: number }[];
  /** Kỳ thi chưa kết thúc, gần nhất trước. */
  exams: ExamDTO[];
  /** Task đã xong trên tổng số của từng môn; môn chưa có task không có mặt. */
  subjects: { subjectId: string; done: number; total: number }[];
};

/** Gọi trong withActor với `snapshot`. `now` để test đặt giờ; mặc định là giờ của database, như bộ lọc `overdue` của task. */
export async function getDashboard(tx: Tx, now?: Temporal.Instant): Promise<DashboardDTO> {
  const [profile] = await tx<{ timezone: string; weekStart: number; now: Date }[]>`
    select timezone, week_start as "weekStart", now() as now from app.profiles where id = app.actor_id()`;
  const { timezone, weekStart } = profile;
  const moment = now ?? Temporal.Instant.fromEpochMilliseconds(profile.now.getTime());
  const date = moment.toZonedDateTimeISO(timezone).toPlainDate();
  const today = dayRange(date, timezone);
  const thisWeek = weekRange(date, timezone, weekStart);
  const { upcoming, week, ...rest } = await dueSummary(tx, {
    now: moment,
    today,
    week: thisWeek,
    soon: dayRange(date.add({ days: UPCOMING_DAYS }), timezone).to,
    limit: UPCOMING_LIMIT,
  });
  // Hôm nay nằm trong tuần này, nên một lần đọc lịch đủ cho cả hai.
  const items = await calendarBetween(tx, thisWeek, { kinds: ["event", "class", "exam", "block"] });
  const span = { startAt: today.from.toString(), endAt: today.to.toString() };
  const first = thisWeek.from.toZonedDateTimeISO(timezone).toPlainDate();
  const scheduled = (kind: CalendarItem["kind"], day: ReturnType<typeof dayRange>) => Math.round(
    items.reduce((sum, item) => (item.kind === kind ? sum + minutesWithin({ startAt: item.startAt, endAt: item.endAt! }, day) : sum), 0));
  const dates = Array.from({ length: 7 }, (_, i) => first.add({ days: i })), ranges = dates.map((day) => dayRange(day, timezone));
  const studied = await studiedMinutes(tx, ranges);
  return {
    ...rest,
    upcomingDeadlines: upcoming,
    week: { ...week, rate: week.total ? week.done / week.total : null },
    schedule: items.filter(({ startAt, endAt }) => touches({ startAt, endAt: endAt! }, span)),
    days: dates.map((day, i) => ({ date: day.toString(), classMin: scheduled("class", ranges[i]), blockMin: scheduled("block", ranges[i]), studiedMin: studied[i] })),
    exams: (await listExams(tx)).filter(({ endAt }) => Date.parse(endAt) > moment.epochMilliseconds).slice(0, EXAM_LIMIT),
    subjects: await subjectProgress(tx),
  };
}
