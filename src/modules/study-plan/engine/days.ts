import { capOn } from "@/modules/scheduling/advice";
import { buildCalendar } from "@/modules/scheduling/calendar";
import { clip, merge, type Span, subtract } from "@/modules/scheduling/spans";
import { dayRange } from "@/shared/time/range";
import type { StudyInput } from "./types";

/** Một ngày của kế hoạch: các chỗ trống, và số phút được dùng. */
export type StudyDay = Span & {
  date: string; weekday: number; spans: Span[];
  /** Giờ muốn học, sau khi trừ dự phòng. */
  nominal: number;
  /** Phần của `nominal` thật sự có chỗ, sau khi trừ phiên đang giữ. */
  cap: number;
};

/** `step` 0 là để tính đúng từng số lẻ như bảng ở PRD 9.1. */
export const downTo = (value: number, step: number) => (step ? Math.floor(value / step + 1e-9) * step : value);
export const upTo = (value: number, step: number) => (step ? Math.ceil(value / step - 1e-9) * step : value);

export const minSession = (sessionMin: number) => Math.min(25, downTo(sessionMin / 2, 5));
const edge = (date: string, zone: string) => {
  const { from, to } = dayRange(Temporal.PlainDate.from(date), zone);
  return { from: from.epochMilliseconds / 60_000, to: to.epochMilliseconds / 60_000 };
};

export function studyDays(input: StudyInput, step: number): { days: StudyDay[]; cappedByProfile: boolean } {
  const { timezone, settings, availability, fixed, examAt } = input;
  const range = { from: edge(input.startDate, timezone).from, to: edge(input.endDate, timezone).to };
  const from = Math.max(range.from, Math.ceil(input.now / 5) * 5);
  const calendar = buildCalendar({ timezone, availability, fixed }, range, from);
  let free = calendar.free;
  if (settings.frames.length) {
    const rules = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => settings.frames.map((frame) => ({ weekday, localStart: frame.from, localEnd: frame.to, kind: "available" as const })));
    const wanted = buildCalendar({ timezone, availability: { rules, exceptions: [] }, fixed: [] }, range, from).free;
    free = subtract(free, subtract(free, wanted));
  }
  const taken = [...input.blocks, ...input.kept];
  free = subtract(free, merge(taken.map((one) => ({ from: one.from - settings.breakMin, to: one.to + settings.breakMin }))));
  if (examAt !== null) free = clip(free, { from: -Infinity, to: examAt });

  const min = step ? minSession(settings.sessionMin) : 0;
  const within = (list: Span[], day: Span) => clip(list, day).reduce((sum, one) => sum + one.to - one.from, 0);
  let cappedByProfile = false;
  const days = calendar.days.filter((day) => day.date >= input.startDate && day.date <= input.endDate).map((day): StudyDay => {
    const wanted = settings.dailyMin[day.weekday] ?? 0, nominal = downTo(wanted * (1 - settings.bufferPct / 100), step);
    const spans = clip(free, day).map((span) => ({ from: Math.ceil(span.from / 5) * 5, to: Math.floor(span.to / 5) * 5 })).filter((span) => span.to - span.from >= Math.max(min, 5));
    const blocked = !settings.shareDays && input.blocks.some((block) => block.study && block.from < day.to && block.to > day.from);
    const most = capOn(input, day.weekday), room = most - within(taken, day);
    if (wanted > most) cappedByProfile = true;
    const cap = blocked || !wanted ? 0 : Math.min(nominal - within(input.kept, day), room, usable(spans, settings.sessionMin, settings.breakMin, min));
    return { ...day, spans, nominal, cap: Math.max(0, downTo(cap, step)) };
  });
  return { days, cappedByProfile };
}

/** Số phút học được trong các chỗ trống, đã trừ giờ nghỉ giữa các phiên. */
function usable(spans: Span[], session: number, rest: number, min: number): number {
  let total = 0;
  for (const { from, to } of spans) {
    let left = to - from;
    while (left >= Math.max(min, 5)) {
      total += Math.min(left, session);
      left -= session + rest;
    }
  }
  return total;
}
