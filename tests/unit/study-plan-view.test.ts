import { expect, test } from "vitest";
import type { ItemDTO, PreviewDTO } from "@/modules/study-plan/domain";
import { START_SETTINGS } from "@/modules/study-plan/templates";
import { attentionText, calendarWeeks, chaptersOf, type Draft, missingChoices, optionText, requestOf, shownSessions, whenProblems, withOption } from "@/modules/study-plan/view";

const draft: Draft = { subjectId: "s", lessonIds: ["a", "b"], template: "own", examId: null, startDate: "2027-01-04", endDate: "2027-01-31", title: " Học ", minutes: { a: 90, z: 30 }, settings: START_SETTINGS };

test("a request carries only the minutes of chosen lessons, and no template", () => {
  expect(requestOf(draft)).toEqual({ subjectId: "s", lessonIds: ["a", "b"], examId: null, startDate: "2027-01-04", endDate: "2027-01-31", title: "Học", minutes: [{ id: "a", min: 90 }], settings: START_SETTINGS });
});

test("what is wrong with the days is said at the field", () => {
  const wrong = (changes: Partial<Draft>, exam: string | null = null) => Object.entries(whenProblems({ ...draft, ...changes }, "2027-01-04", exam)).filter(([, text]) => text).map(([field]) => field);
  expect(wrong({})).toEqual([]);
  expect(wrong({ title: " " })).toEqual(["title"]);
  expect(wrong({ startDate: "2027-01-03" })).toEqual(["startDate"]);
  expect(wrong({ endDate: "2027-01-03" })).toEqual(["endDate"]);
  expect(wrong({ endDate: "" })).toEqual(["endDate"]);
  expect(wrong({}, "2027-01-20")).toEqual(["endDate"]);
  expect(wrong({ endDate: "2028-01-09" })).toEqual(["endDate"]);
  expect(wrong({ settings: { ...START_SETTINGS, dailyMin: [0, 0, 0, 0, 0, 0, 0] } })).toEqual(["days"]);
  expect(wrong({ settings: { ...START_SETTINGS, frames: [{ from: "20:00", to: "19:00" }] } })).toEqual(["frames"]);
});

test("an option changes the draft the way it says", () => {
  const dailyMin = [0, 90, 90, 90, 90, 90, 0];
  expect(withOption(draft, { kind: "more_hours", addMin: 30, dailyMin, paceGoalMin: null }).settings.dailyMin).toEqual(dailyMin);
  expect(withOption(draft, { kind: "more_days", addDays: 3, endDate: "2027-02-03" }).endDate).toBe("2027-02-03");
  expect(withOption(draft, { kind: "slower_pace", paceDays: 9, paceGoalMin: 300, endDate: "2027-02-10" })).toMatchObject({ endDate: "2027-02-10", settings: { paceDays: 9, paceGoalMin: 300 } });
  expect(withOption(draft, { kind: "less_content", topicIds: ["b"] }).lessonIds).toEqual(["a"]);
  expect(optionText({ kind: "less_content", topicIds: ["b"] }, [{ id: "b", name: "Cây" }])).toEqual({ title: "Bớt 1 bài", detail: "Để lại “Cây”." });
});

test("sessions are named by lesson, by chapters, or as the last review", () => {
  const at = Date.parse("2027-01-04T12:00:00Z") / 60_000;
  const shown = shownSessions({ timezone: "Asia/Ho_Chi_Minh", lessons: [{ id: "a", name: "Cây" }], chapters: [{ id: "c", name: "Chương 1" }, { id: "d", name: "Chương 2" }], result: { sessions: [
    { from: at, to: at + 50, topicId: "a", kind: "review", groupIds: [] }, { from: at + 60, to: at + 120, topicId: null, kind: "review", groupIds: ["c", "d"] }, { from: at + 120, to: at + 180, topicId: null, kind: "final", groupIds: [] },
  ] } } as unknown as PreviewDTO);
  expect(shown.map(({ date, from, to, kind, name }) => [date, from, to, kind, name])).toEqual([
    ["2027-01-04", "19:00", "19:50", "review", "Cây"], ["2027-01-04", "20:00", "21:00", "group", "Chương 1, Chương 2"], ["2027-01-04", "21:00", "22:00", "final", "Ôn tổng"],
  ]);
  expect(calendarWeeks("2027-01-06", "2027-01-11", 1).map((week) => [week[0], week[6]])).toEqual([["2027-01-04", "2027-01-10"], ["2027-01-11", "2027-01-17"]]);
});

test("chapters keep their order and add up their lessons; common reviews stand apart", () => {
  const item = (taskId: string, chapterId: string | null, changes: Partial<ItemDTO> = {}) => ({ taskId, chapterId, chapterName: chapterId, kind: "lesson", learnMin: 60, practiceMin: 20, doneMin: 0, learned: false, ...changes }) as ItemDTO;
  const { chapters, reviews } = chaptersOf([item("1", "B", { doneMin: 80, learned: true }), item("2", "B"), item("3", "A"), item("4", null), item("5", null, { kind: "group" })]);
  expect(chapters.map(({ name, plannedMin, doneMin, learned, items }) => [name, plannedMin, doneMin, learned, items.length])).toEqual([["B", 160, 80, 1, 2], ["A", 80, 0, 0, 1], ["Bài không còn trong môn", 80, 0, 0, 1]]);
  expect(reviews.map(({ taskId }) => taskId)).toEqual(["5"]);
});

test("the notice says how much is missing and whether it still fits", () => {
  const say = (behindMin: number, missed: number, fits = true) => attentionText({ ended: false, attention: { behindMin, missed, fits, suggest: true } });
  expect(say(0, 0)).toBeNull();
  expect(say(90, 2)).toBe("Có 2 phiên chưa học đủ, còn 1 giờ 30 chưa có chỗ trên lịch.");
  expect(say(30, 0)).toBe("Còn 30 phút chưa có chỗ trên lịch.");
  expect(say(30, 0, false)).toContain("không đủ giờ trống");
  expect(missingChoices({ startAt: "2027-01-04T01:00:00Z", endAt: "2027-01-04T01:50:00Z" })).toEqual([10, 15, 20, 30, 45, 50, 60, 90]);
});
