// Hàm thuần của phần "Giờ học của tôi" trong Cài đặt, chạy ở trình duyệt.
import { showMinutes } from "@/modules/calendar/plan";
import { addDays, localParts } from "@/shared/time/local";
import { timeProblem } from "@/shared/ui/TimeField";
import type { AvailabilityDTO, ExceptionDTO } from "./dto";
import type { AvailabilityRule, Limits } from "./types";

type Kind = AvailabilityRule["kind"];
export interface HourSpan { kind: Kind; start: string; end: string }
/** `days[0]` là Chủ nhật, như trong hồ sơ. */
export interface HoursValues { days: HourSpan[][]; limits: Limits }

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** Ô giờ không có 24:00, nên hết ngày hiện là 00:00. */
export const readHours = ({ rules, limits }: AvailabilityDTO): HoursValues => ({
  limits,
  days: EVERY_DAY.map((day) => rules.filter(({ weekday }) => weekday === day)
    .map(({ kind, localStart, localEnd }) => ({ kind, start: localStart, end: localEnd === "24:00" ? "00:00" : localEnd }))),
});
export const rulesOf = (days: HourSpan[][]): AvailabilityRule[] =>
  days.flatMap((spans, weekday) => spans.map(({ kind, start, end }) => ({ weekday, localStart: start, localEnd: end === "00:00" ? "24:00" : end, kind })));

/** Khoảng kéo sang ngày hôm sau, không tính khoảng kết thúc đúng nửa đêm. */
export const crosses = ({ start, end }: Pick<HourSpan, "start" | "end">) => start !== "" && end !== "" && end !== "00:00" && end < start && !timeProblem(start) && !timeProblem(end);

/** Khóa `days.{thứ}.{dòng}.start|end`. */
export function hoursProblems({ days, limits }: HoursValues): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {};
  days.forEach((spans, day) => spans.forEach(({ start, end }, i) => {
    found[`days.${day}.${i}.start`] = start ? timeProblem(start) : "Nhập giờ bắt đầu.";
    found[`days.${day}.${i}.end`] = !end ? "Nhập giờ kết thúc." : timeProblem(end) ?? (start === end && start !== "00:00" ? "Phải khác giờ bắt đầu." : undefined);
  }));
  if (!days.some((spans) => spans.some(({ kind }) => kind === "available"))) found.days = "Thêm ít nhất một khoảng rảnh trong tuần.";
  if (limits.maxSessionMin < limits.minSessionMin) found["limits.maxSessionMin"] = "Không được ngắn hơn phiên ngắn nhất.";
  if (limits.dailyCapMin < limits.minSessionMin) found["limits.dailyCapMin"] = "Không được ít hơn phiên ngắn nhất.";
  return found;
}
/** Ngày đầu tiên có lỗi, để mở nó ra trước khi đưa con trỏ tới ô sai. */
export function firstBadDay(problems: Record<string, string | undefined>): number | null {
  const key = Object.keys(problems).find((name) => problems[name] && /^days\.\d/.test(name));
  return key ? Number(key.split(".")[1]) : null;
}

/** "08:00–11:30, 13:30–17:00", khoảng nghỉ nói riêng. */
export function dayText(spans: HourSpan[]): { free: string; rest: string } {
  const list = (kind: Kind) => spans.filter((span) => span.kind === kind).map(({ start, end }) => `${start || "?"}–${end || "?"}`).join(", ");
  return { free: list("available") || "Không có giờ rảnh", rest: list("break") };
}

export const copyDay = (days: HourSpan[][], from: number, to: number[]) => days.map((spans, day) => (to.includes(day) ? days[from]!.map((span) => ({ ...span })) : spans));

/** Các mức chọn được, và cả số đang lưu nếu nó không có trong đó. */
export const minuteOptions = (marks: number[], current: number) =>
  [...new Set([...marks, current])].sort((a, b) => a - b).map((minutes) => ({ value: String(minutes), label: minutes ? showMinutes(minutes) : "Không nghỉ" }));

export const EXCEPTION_NAMES: Record<ExceptionDTO["kind"], string> = { available: "Rảnh thêm", busy: "Bận", break: "Nghỉ" };

/** Ngày bắt đầu, và giờ; "cả ngày" khi khoảng phủ trọn ngày đó. */
export function exceptionWhen({ startAt, endAt }: ExceptionDTO, timezone: string): { date: string; time: string } {
  const start = localParts(startAt, timezone), end = localParts(endAt, timezone);
  const whole = start.time === "00:00" && end.time === "00:00" && end.date === addDays(start.date, 1);
  return { date: start.date, time: whole ? "cả ngày" : `${start.time}–${end.time}${end.date > start.date && end.time !== "00:00" ? " hôm sau" : ""}` };
}
export const weekOrder = (weekStart: number) => EVERY_DAY.map((i) => (i + weekStart) % 7);
