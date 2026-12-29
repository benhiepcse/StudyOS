// Chữ và cách sắp xếp trên các màn hình xếp lịch. Hàm thuần, chạy ở trình duyệt.
import type { CalendarItem, Interval } from "@/modules/calendar/domain";
import { type Piece, planDays, showMinutes, weekDates } from "@/modules/calendar/plan";
import { KIND_PREFIX } from "@/modules/study-plan/domain";
import { addDays, dayLabel, localParts } from "@/shared/time/local";
import type { KeptReason, PlanDTO, PlanGroup, PlanItem, UndoDTO, WarningsDTO } from "./dto";
import type { NewPlanInput } from "./schema";
import type { Change, OptionKind, PlanOption, Unscheduled } from "./types";

type Items = Record<string, PlanItem>;
/** Múi giờ của hồ sơ và ngày hôm nay ở đó. */
export interface Viewer { timezone: string; today: string }

export const TRIGGER_NAMES: Record<NewPlanInput["trigger"], string> = {
  optimize_today: "Xếp lịch hôm nay", optimize_range: "Cân bằng tuần", balance_overdue: "Xếp lại việc trễ",
  balance_hub_workload: "Xếp phần việc của tôi", prioritize_task: "Làm gấp một việc", rebalance_study: "Xếp lại kế hoạch học",
};
export const TARGET_NAMES = { today: "Làm hôm nay", tomorrow: "Làm ngày mai", asap: "Làm sớm nhất có thể" };
export const requestTitle = (request: NewPlanInput) => (request.trigger === "prioritize_task" ? TARGET_NAMES[request.target] : TRIGGER_NAMES[request.trigger]);

/** Task đã xóa hoặc nhóm đã rời thì không còn tên. */
export const nameOf = (items: Items, id: string) => items[id]?.title ?? "Một việc không còn xem được";
/** Tên trong một thay đổi: phiên luyện tập và phiên ôn của một bài cần khác nhau. */
export const changeName = (items: Items, { itemId, study }: Pick<Change, "itemId" | "study">) => (study ? KIND_PREFIX[study.kind] : "") + nameOf(items, itemId);
const quoted = (items: Items, id: string) => (items[id] ? `“${items[id].title}”` : "một việc không còn xem được");

/** Chữ thường ở đầu, để đứng giữa câu. "T2, 28/12" giữ nguyên. */
const inSentence = (label: string) => label.replace(/^[HN]/, (first) => first.toLowerCase());
export function momentText(instant: string, { timezone, today }: Viewer): string {
  const { date, time } = localParts(instant, timezone);
  return `${time}, ${inSentence(dayLabel(date, today))}`;
}
/** "Hôm nay, 09:00–10:30" */
export function spanText({ startAt, endAt }: Interval, { timezone, today }: Viewer): string {
  const start = localParts(startAt, timezone), end = localParts(endAt, timezone);
  return `${dayLabel(start.date, today)}, ${start.time}–${end.time}`;
}

const overlap = (a: Interval, b: Interval) => Date.parse(a.startAt) < Date.parse(b.endAt) && Date.parse(b.startAt) < Date.parse(a.endAt);
const isFixed = (item: CalendarItem): item is CalendarItem & { endAt: string } => item.kind !== "block" && item.endAt !== null;
export const minutesOf = ({ startAt, endAt }: Interval) => (Date.parse(endAt) - Date.parse(startAt)) / 60_000;

// Từng thay đổi ----------------------------------------------------------------------

export interface PlanView { plan: PlanDTO; groups: PlanGroup[]; calendar: CalendarItem[]; viewer: Viewer; /** Ngày cuối đã tải lịch, khi thay đổi còn đi xa hơn. */ until?: string }

/** Vì sao có thay đổi này. Chỉ nói điều thấy được từ dữ liệu, nên câu cuối cùng của phiên bị dời là câu chung. */
const STUDY_WHY = { learn: "Bù phần còn thiếu của bài.", practice: "Bù phần luyện tập còn thiếu.", review: "Ôn lại sau khi học xong bài.", group: "Ôn sau khi học xong các chương này.", final: "Ôn tổng trước ngày kết thúc." };

export function whyText({ kind, itemId, before, after, study }: Change, { plan, groups, calendar, viewer }: PlanView): string {
  const item = plan.items[itemId], due = item?.dueAt ?? null, late = due !== null && Date.parse(due) <= Date.parse(plan.createdAt);
  if (study && kind === "create") return STUDY_WHY[study.kind];
  if (study && kind === "remove") return "Kế hoạch mới không cần phiên này ở đây nữa.";
  if (kind === "create") {
    const left = item?.remainingMin != null ? `Việc còn ${showMinutes(item.remainingMin)}` : "Việc còn thiếu giờ";
    return `${left}, ${due === null ? "chưa có hạn" : `${late ? "đã quá hạn" : "hạn"} lúc ${momentText(due, viewer)}`}.`;
  }
  if (kind === "remove") {
    return plan.unscheduled.some((one) => one.itemId === itemId) ? "Không còn chỗ hợp lệ cho phiên này." : "Các phiên khác đã đủ cho phần còn lại của việc.";
  }
  if (kind === "resize") {
    return minutesOf(after!) > minutesOf(before!) ? "Thêm giờ cho đủ phần còn lại của việc." : "Rút ngắn cho vừa phần còn lại và chỗ trống.";
  }
  const clash = calendar.find((one) => isFixed(one) && overlap(one as Interval, before!));
  if (clash) return `Giờ cũ trùng với “${clash.title}”.`;
  if (due !== null && !late && Date.parse(before!.endAt) > Date.parse(due) + 60_000) return "Giờ cũ kết thúc sau hạn.";
  const taker = groups.flatMap(({ changes }) => changes).find((one) => one.after && one.itemId !== itemId && overlap(one.after, before!));
  if (taker) return `Nhường chỗ cho ${quoted(plan.items, taker.itemId)}.`;
  if (plan.trigger === "prioritize_task" && after!.startAt < before!.startAt) return "Đưa lên chỗ trống sớm hơn.";
  if (study) return "Nhường chỗ cho phần phải học trước.";
  if (plan.trigger === "optimize_range") return "Để các ngày đều giờ hơn.";
  return "Để vừa giờ rảnh và giới hạn mỗi ngày của bạn.";
}

const KIND_WORDS = { create: "xếp mới", move: "dời", resize: "đổi độ dài", remove: "bỏ" };
/** "Dời 2 phiên, xếp mới 1 phiên" */
export function groupText({ changes }: Pick<PlanGroup, "changes">): string {
  const text = (["move", "create", "resize", "remove"] as const)
    .map((kind) => ({ kind, count: changes.filter((change) => change.kind === kind).length })).filter(({ count }) => count)
    .map(({ kind, count }) => `${KIND_WORDS[kind]} ${count} phiên`).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const countChanges = (groups: Pick<PlanGroup, "changes">[]) => groups.reduce((sum, { changes }) => sum + changes.length, 0);

// Việc chưa xếp -----------------------------------------------------------------------

export function unscheduledText({ reason, missingMin, blockedBy }: Unscheduled, items: Items): string {
  const short = missingMin === null ? "" : `Thiếu ${showMinutes(missingMin)}. `;
  switch (reason) {
    case "NEEDS_ESTIMATE": return "Chưa biết việc này còn cần bao nhiêu phút.";
    case "NO_FREE_TIME": return `${short}Không còn giờ rảnh.`;
    case "DAILY_CAP": return `${short}Đã đủ giới hạn mỗi ngày.`;
    case "SESSION_TOO_SHORT": return `${short}Chỗ trống còn lại quá ngắn cho một phiên.`;
    case "AFTER_DEADLINE": return `${short}Chỉ còn chỗ sau hạn.`;
    case "BLOCKED_BY_DEPENDENCY": return blockedBy.length ? `Phải chờ ${blockedBy.map((id) => quoted(items, id)).join(", ")} xong trước.` : "Phải chờ một việc khác xong trước.";
  }
}
export const taskHref = (item: PlanItem) => (item.kind === "task" ? `/tasks/${item.id}` : item.hub && `/hubs/${item.hub.id}?tab=board&task=${item.id}`);

// Phương án khi thiếu giờ -----------------------------------------------------------------

export const OPTION_NAMES: Record<OptionKind, string> = {
  defer_lower_priority: "Dời việc ưu tiên thấp hơn", split: "Làm được bao nhiêu hay bấy nhiêu", reduce_estimate: "Sửa số phút còn lại",
  extend_availability: "Thêm giờ rảnh", accept_shortfall: "Giữ lịch như cũ",
};
/** Phương án mà server áp dụng được; hai cái còn lại chỉ để đọc. */
export const canApply = (kind: OptionKind): kind is "defer_lower_priority" | "split" | "extend_availability" => kind !== "reduce_estimate" && kind !== "accept_shortfall";

/** Hậu quả của phương án, bằng số. */
export function optionText({ kind, placedMin, laterMin, missingMin, movedItemIds, addAvailability }: Omit<PlanOption, "groups">, items: Items, viewer: Viewer): string {
  const missing = missingMin > 0 ? `, còn thiếu ${showMinutes(missingMin)}` : "";
  const placed = [placedMin > 0 && `${showMinutes(placedMin)} trong khoảng đã chọn`, laterMin > 0 && `${showMinutes(laterMin)} vào những ngày sau`].filter(Boolean).join(", ");
  const result = `Xếp được ${placed || "0 phút"}${missing}.`;
  switch (kind) {
    case "defer_lower_priority": return `Dời ${movedItemIds.map((id) => quoted(items, id)).join(", ")}, vẫn kịp hạn. ${result}`;
    case "split": return result;
    case "reduce_estimate": return placedMin > 0 ? `Khoảng này chỉ đủ chỗ cho ${showMinutes(placedMin)}.` : "Khoảng này không còn chỗ nào.";
    case "extend_availability":
      return `Rảnh thêm ${addAvailability.map((span) => inSentence(spanText(span, viewer))).join("; ")}, chỉ lần này. ${movedItemIds.length ? `Dời ${movedItemIds.map((id) => quoted(items, id)).join(", ")}. ` : ""}${result}`;
    case "accept_shortfall": return `Không đổi gì, việc này còn thiếu ${showMinutes(missingMin)}.`;
  }
}

// Trước và sau -------------------------------------------------------------------------

export type EntryState = "same" | "fixed" | "new" | "moved" | "resized" | "removed";
export interface Entry extends Interval { key: string; title: string; state: EntryState; late: boolean; displaced: false }
export interface ComparedDay { date: string; before: Piece<Entry>[]; after: Piece<Entry>[]; beforeMin: number; afterMin: number }

/**
 * Mọi ngày có thay đổi, kể cả thay đổi đang bỏ chọn, để ngày không biến mất khi bỏ dấu tick. `chosen` là các nhóm đang chọn.
 * Số phút là của các phiên, không tính giờ học và sự kiện.
 */
export function compareDays({ plan, groups, calendar, until, viewer: { timezone } }: PlanView, chosen: Set<string>): ComparedDay[] {
  const all = groups.flatMap(({ changes }) => changes), touched = new Set(all.map(({ blockId }) => blockId));
  const dates = new Set(all.flatMap(({ before, after }) => [before, after]).flatMap((span) => (span ? [localParts(span.startAt, timezone).date, localParts(Date.parse(span.endAt) - 1, timezone).date] : [])));
  const entry = (key: string, title: string, { startAt, endAt }: Interval, state: EntryState, late = false): Entry => ({ key, title, startAt, endAt, state, late, displaced: false });
  const still = calendar.flatMap((item) => (item.endAt === null || touched.has(item.sourceId) ? [] : [entry(item.key, item.title, item as Interval, item.kind === "block" ? "same" : "fixed")]));
  const before = [...still], after = [...still];
  for (const group of groups) {
    group.changes.forEach((change, i) => {
      const key = change.blockId ?? `${group.id}:${i}`, title = changeName(plan.items, change), on = chosen.has(group.id);
      const state = ({ create: "new", move: "moved", resize: "resized", remove: "removed" } as const)[change.kind];
      if (change.before) before.push(entry(key, title, change.before, on ? state : "same"));
      if (!on && change.before) after.push(entry(key, title, change.before, "same"));
      if (on && change.after) after.push(entry(key, title, change.after, state, change.late));
    });
  }
  const sorted = [...dates].sort().filter((date) => !until || date <= until), sessions = (list: Entry[]) => planDays(list.filter(({ state }) => state !== "fixed"), sorted, timezone);
  const [was, will] = [planDays(before, sorted, timezone), planDays(after, sorted, timezone)], [wasMin, willMin] = [sessions(before), sessions(after)];
  return sorted.map((date, i) => ({ date, before: was[i]!.pieces, after: will[i]!.pieces, beforeMin: wasMin[i]!.minutes, afterMin: willMin[i]!.minutes }));
}

// Áp dụng và hoàn tác ----------------------------------------------------------------------

const KEPT: Record<KeptReason, string> = {
  CHANGED: "đã được sửa sau đó", STARTED: "đã bắt đầu hoặc giờ cũ đã qua", TAKEN: "giờ cũ đã có việc khác", TASK_GONE: "task đã xong, đã xóa hoặc không còn là việc của bạn",
};
export const keptText = ({ title, reason }: UndoDTO["kept"][number]) => `“${title}”: ${KEPT[reason]}`;
export function undoText({ undone, kept }: UndoDTO): { title: string; description?: string } {
  const description = kept.length ? `Giữ nguyên ${kept.map(keptText).join("; ")}.` : undefined;
  return undone ? { title: `Đã hoàn tác ${undone} thay đổi`, description } : { title: "Chưa hoàn tác được thay đổi nào", description };
}

// Cảnh báo ----------------------------------------------------------------------------

export interface WarningLine { key: "clash" | "overload" | "risk"; title: string; detail: string; action: string; request: NewPlanInput }

/** Mỗi loại một dòng, nói rõ mục gần nhất; nút xử lý đúng mục đó. */
export function warningLines({ clashes, overloadedDays, atRisk, items }: WarningsDTO, viewer: Viewer, weekStart: number): WarningLine[] {
  const { timezone, today } = viewer, lines: WarningLine[] = [];
  const more = (count: number, what: string) => (count > 1 ? ` Còn ${count - 1} ${what} khác.` : "");
  const fix = (date: string): Pick<WarningLine, "action" | "request"> => {
    if (date <= today) return { action: TRIGGER_NAMES.optimize_today, request: { trigger: "optimize_today" } };
    const week = weekDates(date, weekStart);
    return { action: "Cân bằng tuần đó", request: { trigger: "optimize_range", from: week[0]!, to: week[6]! } };
  };
  const clash = [...clashes].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0];
  if (clash) {
    lines.push({ key: "clash", title: "Trùng giờ", ...fix(localParts(clash.startAt, timezone).date),
      detail: `${quoted(items, clash.itemId).replace(/^m/, "M")} trùng với ${clash.with === "fixed" ? "lịch cố định" : "một phiên khác"} lúc ${momentText(clash.startAt, viewer)}.${more(clashes.length, "chỗ trùng")}` });
  }
  const day = overloadedDays[0];
  if (day) {
    lines.push({ key: "overload", title: "Quá nhiều giờ", ...fix(day.date),
      detail: `${dayLabel(day.date, today)} có ${showMinutes(day.minutes)}, quá giới hạn ${showMinutes(day.capMin)}.${more(overloadedDays.length, "ngày")}` });
  }
  const risk = [...atRisk].filter(({ itemId }) => items[itemId]).sort((a, b) => Date.parse(items[a.itemId]!.dueAt ?? "") - Date.parse(items[b.itemId]!.dueAt ?? ""))[0];
  if (risk) {
    const item = items[risk.itemId]!;
    lines.push({ key: "risk", title: "Có thể trễ hạn", action: "Xếp việc này trước",
      detail: `“${item.title}” còn thiếu ${showMinutes(risk.missingMin)} trước hạn ${momentText(item.dueAt!, viewer)}.${more(atRisk.length, "việc")}`,
      request: { trigger: "prioritize_task", target: "asap", ...(item.kind === "task" ? { taskId: item.id } : { hubTaskId: item.id }) } });
  }
  return lines;
}

/** Tuần đã qua hẳn, hoặc xa hơn một năm, thì server không xếp. */
export const canBalance = (last: string, today: string) => last >= today && last <= addDays(today, 366);
