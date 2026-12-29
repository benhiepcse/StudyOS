import { addDays, addMonths, dayLabel, daysBetween, weekdayOf } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import type { GoalDTO, GoalPeriod, GoalTask, OrderReason } from "./domain";

// Hàm thuần của trang và form Mục tiêu.

export const PERIOD_NAMES: Record<GoalPeriod, string> = { week: "Tuần", month: "Tháng", year: "Năm" };

/** Ngày cuối của tuần, tháng hoặc năm có ngày `today`. */
export function endOfPeriod(period: GoalPeriod, today: string, weekStart: number): string {
  if (period === "week") return addDays(today, 6 - ((weekdayOf(today) - weekStart + 7) % 7));
  if (period === "year") return `${today.slice(0, 4)}-12-31`;
  return addDays(addMonths(`${today.slice(0, 8)}01`, 1), -1);
}

/** Các danh sách luôn được xếp, để chọn rồi bỏ chọn thì không phải là thay đổi: chỉ trường đã đổi mới được gửi. */
export interface GoalValues { title: string; period: GoalPeriod; dueOn: string; subjectIds: string[]; taskIds: string[]; topicIds: string[] }

export const readGoal = (goal: GoalDTO | null, today: string, weekStart: number): GoalValues => ({
  title: goal?.title ?? "", period: goal?.period ?? "week", dueOn: goal?.dueOn ?? endOfPeriod("week", today, weekStart),
  subjectIds: [...goal?.subjectIds ?? []].sort(), taskIds: [...goal?.taskIds ?? []].sort(), topicIds: [...goal?.topicIds ?? []].sort(),
});

export const goalProblems = ({ title, dueOn }: GoalValues): Record<string, string | undefined> => ({
  title: title.trim() ? undefined : "Nhập tên mục tiêu.",
  dueOn: dueOn ? dateProblem(dueOn) : "Chọn ngày cuối.",
});

/** Đổi khoảng thì ngày cuối đổi theo, trừ khi người dùng đã chọn một ngày riêng. */
export function changePeriod({ period, dueOn }: GoalValues, next: GoalPeriod, today: string, weekStart: number): Partial<GoalValues> {
  const own = dueOn && dueOn !== endOfPeriod(period, today, weekStart);
  return { period: next, ...(!own && { dueOn: endOfPeriod(next, today, weekStart) }) };
}

export const withId = (ids: string[], id: string) => [...new Set([...ids, id])].sort();
export const without = (ids: string[], gone: Iterable<string>) => {
  const set = new Set(gone);
  return ids.filter((id) => !set.has(id));
};

/** "Hạn T5, 31/12 · còn 7 ngày" */
export function dueText(dueOn: string, today: string): string {
  const days = daysBetween(today, dueOn), left = days < 0 ? ` · trễ ${-days} ngày` : days > 1 ? ` · còn ${days} ngày` : "";
  return `Hạn ${days >= -1 && days <= 1 ? dayLabel(dueOn, today).toLowerCase() : dayLabel(dueOn, today)}${left}`;
}

const REASONS: Record<NonNullable<OrderReason>, string> = { unfinished: "", due: "hạn sớm hơn", priority: "ưu tiên cao hơn", order: "được thêm trước" };
/**
 * Vì sao task này đứng trước, chỉ nói một lần cho một dãy task cùng lý do. Task cuối cùng còn chưa xong thì không cần nói.
 */
export function whyFirst(tasks: Pick<GoalTask, "reason">[], index: number): string | undefined {
  const { reason } = tasks[index]!;
  return reason && reason !== tasks[index - 1]?.reason && REASONS[reason] ? `Đứng trước vì ${REASONS[reason]}` : undefined;
}
