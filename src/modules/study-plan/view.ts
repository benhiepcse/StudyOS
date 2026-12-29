// Chữ và cách sắp xếp trên các màn hình kế hoạch học. Hàm thuần, chạy ở trình duyệt.
import type { Placed, TopicDTO } from "@/modules/academic/tree";
import { showMinutes, weekDates } from "@/modules/calendar/plan";
import { addDays, dayLabel, localParts, showDate, WEEKDAY_NAMES } from "@/shared/time/local";
import type { ItemDTO, PreviewDTO, SessionDTO, StudyOption, StudyPlanDTO } from "./domain";
import type { PreviewInput, StudyPlanSettings } from "./schema";

export const KINDS = {
  learn: { word: "Học", color: "var(--mod-courses)" }, practice: { word: "Luyện tập", color: "var(--mod-tasks)" }, review: { word: "Ôn", color: "var(--mod-exams)" },
  group: { word: "Ôn chương", color: "var(--mod-exams)" }, final: { word: "Ôn tổng", color: "var(--mod-exams)" },
} as const;

// Nháp của ba bước -----------------------------------------------------------------------

export type Draft = {
  subjectId: string; lessonIds: string[]; template: string;
  examId: string | null; startDate: string; endDate: string; title: string;
  minutes: Record<string, number | null>; settings: StudyPlanSettings;
};

export const requestOf = ({ template: _, minutes, lessonIds, title, ...rest }: Draft): PreviewInput => ({
  ...rest, title: title.trim(), lessonIds, minutes: Object.entries(minutes).filter(([id]) => lessonIds.includes(id)).map(([id, min]) => ({ id, min })),
});

/** Lỗi của bước "Khi nào", theo tên ô. */
export function whenProblems({ startDate, endDate, title, settings }: Draft, today: string, examDate: string | null): Record<string, string | undefined> {
  const real = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);
  return {
    title: title.trim() ? undefined : "Nhập tên kế hoạch.",
    startDate: !real(startDate) ? "Chọn ngày bắt đầu." : startDate < today ? "Ngày bắt đầu phải từ hôm nay trở đi." : undefined,
    endDate: !real(endDate) ? "Chọn ngày kết thúc." : real(startDate) && endDate < startDate ? "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu."
      : examDate && endDate > examDate ? "Ngày kết thúc không được sau ngày thi." : real(startDate) && endDate >= addDays(startDate, 370) ? "Mỗi kế hoạch dài tối đa một năm." : undefined,
    days: settings.dailyMin.some((one) => one > 0) ? undefined : "Chọn ít nhất một ngày học trong tuần.",
    frames: settings.frames.every(({ from, to }) => /^\d{2}:\d{2}$/.test(from) && /^\d{2}:\d{2}$/.test(to) && to > from) ? undefined : "Mỗi khung giờ cần giờ bắt đầu và giờ kết thúc muộn hơn.",
  };
}

/** Nháp sau khi nhận một cách xử lý thiếu giờ. */
export function withOption(draft: Draft, option: StudyOption): Draft {
  const set = (settings: Partial<StudyPlanSettings>) => ({ ...draft, settings: { ...draft.settings, ...settings } });
  switch (option.kind) {
    case "more_hours": case "add_weekday": return set({ dailyMin: option.dailyMin, paceGoalMin: option.paceGoalMin });
    case "more_days": return { ...draft, endDate: option.endDate };
    case "slower_pace": return { ...set({ paceDays: option.paceDays, paceGoalMin: option.paceGoalMin }), endDate: option.endDate };
    case "less_content": return { ...draft, lessonIds: draft.lessonIds.filter((id) => !option.topicIds.includes(id)) };
  }
}

export function optionText(option: StudyOption, lessons: { id: string; name: string }[]): { title: string; detail: string } {
  switch (option.kind) {
    case "more_hours": return { title: "Học lâu hơn mỗi ngày", detail: `Thêm ${showMinutes(option.addMin)} vào mỗi ngày học.` };
    case "add_weekday": return { title: `Học thêm ${WEEKDAY_NAMES[option.weekday]}`, detail: `${showMinutes(option.dailyMin[option.weekday]!)} mỗi ${WEEKDAY_NAMES[option.weekday]}.` };
    case "more_days": return { title: "Kết thúc muộn hơn", detail: `Thêm ${option.addDays} ngày, tới ${showDate(option.endDate)}.` };
    case "slower_pace": return { title: "Giãn nhịp chương", detail: `Mỗi chương ${option.paceDays} ngày, kết thúc ${showDate(option.endDate)}.` };
    case "less_content": {
      const names = option.topicIds.map((id) => lessons.find((one) => one.id === id)?.name).filter(Boolean), shown = names.slice(0, 3).map((name) => `“${name}”`).join(", ");
      return { title: `Bớt ${names.length} bài`, detail: `Để lại ${shown}${names.length > 3 ? ` và ${names.length - 3} bài khác` : ""}.` };
    }
  }
}

// Bản xem trước ----------------------------------------------------------------------------

export type Shown = { id: string; date: string; from: string; to: string; minutes: number; kind: keyof typeof KINDS; name: string };

export function shownSessions({ result, lessons, chapters, timezone }: PreviewDTO): Shown[] {
  const names = new Map([...lessons, ...chapters].map(({ id, name }) => [id, name]));
  return result.sessions.map(({ from, to, topicId, kind, groupIds }, i) => {
    const start = localParts(from * 60_000, timezone), end = localParts(to * 60_000, timezone);
    return {
      id: `${i}`, date: start.date, from: start.time, to: end.time, minutes: to - from, kind: kind === "review" && !topicId ? "group" : kind,
      name: topicId ? names.get(topicId)! : kind === "final" ? "Ôn tổng" : groupIds.map((id) => names.get(id)).join(", "),
    };
  });
}

/** Các tuần từ ngày đầu tới ngày cuối, mỗi tuần bảy ngày. */
export function calendarWeeks(from: string, to: string, weekStart: number): string[][] {
  const weeks: string[][] = [];
  for (let week = weekDates(from, weekStart); week[0]! <= to; week = weekDates(addDays(week[0]!, 7), weekStart)) weeks.push(week);
  return weeks;
}

export const shortDate = (date: string) => showDate(date).slice(0, 5);
export const rangeText = (from: string, to: string) => (from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`);

/** Các bài được chọn sẵn: chưa học, và không nằm trong kế hoạch khác. `taken` là task của các bài đã có kế hoạch. */
export const selectable = (rows: Placed<TopicDTO>[], taken: ReadonlySet<string>) => rows.filter(({ hasChildren, task }) => !hasChildren && task?.status !== "completed" && !(task && taken.has(task.id))).map(({ id }) => id);

// Theo dõi ---------------------------------------------------------------------------------

export type Chapter = { id: string; name: string; items: ItemDTO[]; doneMin: number; plannedMin: number; learned: number };
/** Theo chương, đúng thứ tự trong kế hoạch. Buổi ôn chung đứng cuối. */
export function chaptersOf(items: ItemDTO[]): { chapters: Chapter[]; reviews: ItemDTO[] } {
  const chapters = new Map<string, Chapter>();
  for (const item of items.filter(({ kind }) => kind === "lesson")) {
    const id = item.chapterId ?? "none";
    const chapter = chapters.get(id) ?? { id, name: item.chapterName ?? "Bài không còn trong môn", items: [], doneMin: 0, plannedMin: 0, learned: 0 };
    chapter.items.push(item);
    chapter.doneMin += item.doneMin;
    chapter.plannedMin += item.learnMin + item.practiceMin;
    chapter.learned += item.learned ? 1 : 0;
    chapters.set(id, chapter);
  }
  return { chapters: [...chapters.values()], reviews: items.filter(({ kind }) => kind !== "lesson") };
}

export function attentionText({ attention: { behindMin, missed, fits }, ended }: Pick<StudyPlanDTO, "attention" | "ended">): string | null {
  if (!behindMin && !missed) return null;
  const lost = missed ? `${missed} phiên chưa học đủ` : "", behind = behindMin ? `còn ${showMinutes(behindMin)} chưa có chỗ trên lịch` : "phiên ôn đó chưa được xếp lại";
  const text = lost ? `Có ${lost}, ${behind}.` : `C${behind.slice(1)}.`;
  return ended ? text : fits ? text : `${text} Từ giờ tới ngày kết thúc không đủ giờ trống cho phần này.`;
}

const STATES = { upcoming: "Sắp tới", now: "Đang diễn ra", waiting: "Chưa trả lời", done: "Đã xong", partial: "Còn thiếu", missed: "Chưa học" };
export const stateText = ({ state, missingMin }: Pick<SessionDTO, "state" | "missingMin">) => (state === "partial" ? `Còn thiếu ${showMinutes(missingMin!)}` : STATES[state]);
export const RATINGS = { good: "Nhớ", partial: "Nhớ một phần", forgot: "Quên" } as const;

export function whenText({ startAt, endAt }: { startAt: string; endAt: string }, timezone: string, today: string): string {
  const start = localParts(startAt, timezone);
  return `${dayLabel(start.date, today)}, ${start.time}–${localParts(endAt, timezone).time}`;
}

/** Các số phút còn thiếu để chọn nhanh: tới gấp đôi phiên, vì bài có thể khó hơn dự kiến. */
export function missingChoices({ startAt, endAt }: { startAt: string; endAt: string }): number[] {
  const length = (Date.parse(endAt) - Date.parse(startAt)) / 60_000;
  return [...new Set([10, 15, 20, 30, 45, 60, 90, 120, Math.ceil(length / 5) * 5])].filter((one) => one <= Math.max(30, length * 2)).sort((a, b) => a - b);
}
