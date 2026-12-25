import type { TimeRange } from "@/shared/time/range";
import { instantAt } from "@/shared/time/zone";
import type { Interval, SeriesKind } from "./domain";

// Lịch lặp: hàm thuần. Database chỉ lưu quy tắc và ngoại lệ; các buổi luôn được tính ra ở đây.
//
// "Ngày gốc" là ngày mà quy tắc cho ra buổi đó. Nó là danh tính của buổi: dời hay hủy không làm nó đổi.

export const MAX_SESSION_HOURS = 12;
export const MAX_SPAN_DAYS = 366;

/** Phần quyết định các buổi rơi vào lúc nào. Giờ là giờ địa phương ở `timezone`; ngày tính cả hai đầu. */
export type Rule = {
  /** 0 = Chủ nhật … 6 = Thứ bảy. */
  weekday: number;
  localStart: string;
  localEnd: string;
  /** Múi giờ lúc tạo. Không đổi theo hồ sơ. */
  timezone: string;
  startDate: string;
  endDate: string;
  /** 2 là cách tuần, đếm từ buổi đầu tiên. */
  intervalWeeks: number;
};

export type Series = Rule & {
  id: string;
  subjectId: string | null;
  kind: SeriesKind;
  title: string;
  location: string | null;
  notes: string | null;
  version: number;
};

export type SeriesException = {
  occurrenceDate: string;
  action: "cancelled" | "moved";
  /** Có khi và chỉ khi `moved`. */
  startAt: string | null;
  endAt: string | null;
  /** null: theo quy tắc. Chữ rỗng: buổi này không có địa điểm. */
  location: string | null;
};

export type Occurrence = Interval & {
  /** `series:{seriesId}:{originalDate}`. Dời buổi không làm đổi khóa. */
  key: string;
  seriesId: string;
  originalDate: string;
  location: string | null;
  /** Giờ khác với quy tắc. Buổi chỉ đổi địa điểm thì không. */
  moved: boolean;
};

const dateOf = (text: string) => Temporal.PlainDate.from(text);
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const stepDays = (rule: Rule) => 7 * rule.intervalWeeks;
const daysBetween = (from: Temporal.PlainDate, to: Temporal.PlainDate) => from.until(to, { largestUnit: "days" }).days;

/** Ngày đầu tiên đúng thứ, từ `startDate` trở đi. */
function firstDate(rule: Rule): Temporal.PlainDate {
  const start = dateOf(rule.startDate);
  return start.add({ days: (rule.weekday - start.dayOfWeek + 7) % 7 });
}

export const firstSession = (rule: Rule): string => String(firstDate(rule));

/** Quy tắc có cho ra một buổi vào ngày này không, kể cả khi buổi đó đã bị hủy hay dời. */
export function isSession(rule: Rule, date: string): boolean {
  const days = daysBetween(firstDate(rule), dateOf(date));
  return days >= 0 && days % stepDays(rule) === 0 && date <= rule.endDate;
}

/** Giờ của một buổi khi chưa có ngoại lệ. */
export function sessionTimes(rule: Rule, date: string): Interval {
  const start = instantAt({ date, time: rule.localStart }, rule.timezone);
  let end = instantAt({ date, time: rule.localEnd }, rule.timezone);
  // Đêm đổi giờ mùa, giờ bắt đầu bị bỏ qua có thể bị đẩy tới sau giờ kết thúc. Khi đó giữ độ dài của buổi.
  if (end <= start) end = new Date(start.getTime() + (minutesOf(rule.localEnd) - minutesOf(rule.localStart)) * 60_000);
  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

/**
 * Các buổi chạm vào khoảng, xếp theo giờ thật. Buổi dời được xét theo giờ mới: dời từ ngoài vào thì có, dời ra thì
 * không. `exceptions` phải có ngoại lệ của mọi ngày gốc trong khoảng, và mọi buổi được dời vào khoảng.
 * Không có `range` thì trả mọi buổi của quy tắc.
 */
export function expandSeries(series: Series, exceptions: SeriesException[], range?: TimeRange): Occurrence[] {
  const byDate = new Map(exceptions.map((item) => [item.occurrenceDate, item]));
  const dates = new Set(exceptions.map((item) => item.occurrenceDate).filter((date) => isSession(series, date)));
  // Một buổi nằm trọn trong một ngày địa phương, nên chỉ cần xét các ngày mà khoảng chạm vào.
  const localDate = (instant: Temporal.Instant) => instant.toZonedDateTimeISO(series.timezone).toPlainDate();
  const [first, step] = [firstDate(series), stepDays(series)];
  const skipped = range ? Math.max(0, Math.ceil(daysBetween(first, localDate(range.from)) / step)) : 0;
  const last = range ? String(localDate(range.to)) : series.endDate;
  for (let day = first.add({ days: skipped * step }); ; day = day.add({ days: step })) {
    const date = String(day);
    if (date > last || date > series.endDate) break;
    dates.add(date);
  }

  const occurrences: Occurrence[] = [];
  for (const originalDate of dates) {
    const exception = byDate.get(originalDate);
    if (exception?.action === "cancelled") continue;
    const planned = sessionTimes(series, originalDate);
    const { startAt, endAt } = exception ? movedTimes(exception) : planned;
    const outside =
      range && (Date.parse(endAt) <= range.from.epochMilliseconds || Date.parse(startAt) >= range.to.epochMilliseconds);
    if (outside) continue;
    occurrences.push({
      key: `series:${series.id}:${originalDate}`,
      seriesId: series.id,
      originalDate,
      startAt,
      endAt,
      location: exception?.location == null ? series.location : exception.location || null,
      moved: startAt !== planned.startAt || endAt !== planned.endAt,
    });
  }
  return occurrences.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
}

/** Đưa về cùng một dạng ISO, vì JSON của Postgres viết "+00:00". */
const movedTimes = ({ startAt, endAt }: SeriesException): Interval => ({
  startAt: new Date(startAt!).toISOString(),
  endAt: new Date(endAt!).toISOString(),
});

/** Vì sao quy tắc này không lưu được, và ở trường nào. Database kiểm tra cùng các giới hạn. */
export function ruleProblem(rule: Rule): { field: "localEnd" | "endDate" | "weekday"; message: string } | null {
  const minutes = minutesOf(rule.localEnd) - minutesOf(rule.localStart);
  if (minutes <= 0) return { field: "localEnd", message: "Giờ kết thúc phải sau giờ bắt đầu." };
  if (minutes > MAX_SESSION_HOURS * 60) return { field: "localEnd", message: `Mỗi buổi dài tối đa ${MAX_SESSION_HOURS} giờ.` };
  // Đầu vào đã chặn các năm này; chỉ `changeRule` mới đẩy một đầu ra ngoài được.
  if (rule.startDate < "2000-01-01" || rule.endDate > "2099-12-31") {
    return { field: "weekday", message: "Đổi sang thứ này làm lịch ra ngoài các năm 2000 đến 2099." };
  }
  if (rule.endDate < rule.startDate) return { field: "endDate", message: "Ngày kết thúc phải từ ngày bắt đầu trở đi." };
  if (daysBetween(dateOf(rule.startDate), dateOf(rule.endDate)) > MAX_SPAN_DAYS) {
    return { field: "endDate", message: `Lịch lặp kéo dài tối đa ${MAX_SPAN_DAYS} ngày.` };
  }
  if (firstSession(rule) > rule.endDate) return { field: "endDate", message: "Không có buổi nào trong khoảng ngày này." };
  return null;
}

// Sửa ---------------------------------------------------------------------------

export type RulePatch = Partial<Omit<Rule, "timezone">>;

/**
 * Quy tắc sau khi sửa. Có `from` (ngày gốc của một buổi) thì quy tắc mới bắt đầu từ chính buổi đó.
 *
 * Đổi thứ là chuyển từng buổi sang thứ mới TRONG TUẦN CỦA NÓ (`weekStart` theo hồ sơ), nên không mất buổi nào và lịch
 * cách tuần không nhảy sang tuần kia. Ngày đầu và ngày cuối dời theo buổi đầu và buổi cuối; nếu không, buổi ở hai đầu
 * sẽ lọt ra ngoài. Ngày nào do người dùng gửi, khác ngày đang có, thì là giới hạn và được giữ đúng như vậy.
 */
export function changeRule(rule: Rule, patch: RulePatch, weekStart: number, from?: string): Rule {
  const next: Rule = { ...rule, ...patch };
  const [startSent, endSent] = [next.startDate !== rule.startDate, next.endDate !== rule.endDate];
  if (from && from !== firstSession(rule)) next.startDate = from;
  if (next.weekday === rule.weekday) return next;

  const inWeek = (weekday: number) => (weekday - weekStart + 7) % 7;
  const shift = inWeek(next.weekday) - inWeek(rule.weekday);
  const first = startSent ? firstDate(next) : (from ? dateOf(from) : firstDate(rule)).add({ days: shift });
  if (!startSent) next.startDate = String(first);
  if (!endSent) {
    // Buổi cuối của cùng các tuần đó ở thứ cũ, rồi dời như mọi buổi khác.
    const steps = Math.floor(daysBetween(first.subtract({ days: shift }), dateOf(rule.endDate)) / stepDays(next));
    next.endDate = String(first.add({ days: steps * stepDays(next) }));
  }
  return next;
}

/**
 * Ngoại lệ nào còn dùng được sau khi quy tắc đổi từ `before` thành `after`, và ngày gốc của những ngoại lệ bị bỏ vì
 * buổi của chúng không còn.
 *
 * - Buổi chỉ đổi địa điểm thì theo giờ mới của quy tắc; buổi đã dời thì đứng yên ở giờ đã dời.
 * - `edited` là buổi mà người dùng đang bấm vào khi sửa "từ buổi này trở đi": nó phải theo giờ và địa điểm vừa nhập,
 *   dù trước đó đã bị dời.
 */
export function carryExceptions(
  before: Rule & { location: string | null },
  after: Rule & { location: string | null },
  exceptions: SeriesException[],
  edited?: string,
): { kept: SeriesException[]; dropped: string[] } {
  const kept: SeriesException[] = [];
  const dropped: string[] = [];
  const newTimes = before.localStart !== after.localStart || before.localEnd !== after.localEnd;
  for (const item of exceptions) {
    const { occurrenceDate, action } = item;
    if (!isSession(after, occurrenceDate)) dropped.push(occurrenceDate);
    else if (action === "cancelled") kept.push(item);
    else {
      const [own, planned] = [movedTimes(item), sessionTimes(before, occurrenceDate)];
      const onPlan = own.startAt === planned.startAt && own.endAt === planned.endAt;
      const location = occurrenceDate === edited && before.location !== after.location ? null : item.location;
      if (newTimes && onPlan) kept.push({ ...item, ...sessionTimes(after, occurrenceDate), location });
      else if (newTimes && occurrenceDate === edited) dropped.push(occurrenceDate);
      else kept.push({ ...item, location });
    }
  }
  return { kept, dropped };
}
