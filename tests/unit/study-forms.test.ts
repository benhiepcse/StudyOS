import { expect, test } from "vitest";
import { countdown, examInput, examProblems, readExam, splitExams } from "@/modules/exams/form";
import type { ExamDTO } from "@/modules/exams/domain";
import { changePeriod, dueText, endOfPeriod, readGoal, whyFirst, withId, without } from "@/modules/goals/form";
import { DEFAULT_BANDS, type SubjectGradesDTO } from "@/modules/grades/domain";
import { bandInput, bandProblems, brief, decimal, gradeInput, gradeProblems, liveResult, lostBy, readGrades, showNumber } from "@/modules/grades/form";

const ZONE = "Asia/Ho_Chi_Minh";
const exam = (startAt: string, endAt: string): ExamDTO => ({ id: "e", subjectId: "s", title: "Thi", startAt, endAt, durationMin: (Date.parse(endAt) - Date.parse(startAt)) / 60_000, location: null, notes: null, version: 1 });

test("the countdown counts days of the profile, not stretches of 24 hours", () => {
  const morning = exam("2026-12-26T00:30:00Z", "2026-12-26T02:00:00Z"); // 07:30 to 09:00 in Vietnam
  const at = (iso: string) => countdown(morning, Date.parse(iso), ZONE);
  expect(at("2026-12-24T16:59:00Z")).toEqual({ past: false, label: "Còn 2 ngày", days: 2 }); // 23:59 on the 24th
  expect(at("2026-12-24T17:00:00Z").label).toBe("Ngày mai"); // midnight
  expect(at("2026-12-25T17:00:00Z").label).toBe("Hôm nay");
  expect(at("2026-12-26T00:30:00Z").label).toBe("Đang thi");
  expect(at("2026-12-26T02:00:00Z")).toEqual({ past: true, label: "Đã thi" });
});

test("exams: the closest first, the past ones apart with the newest first", () => {
  const list = [1, 2, 3, 4].map((day) => exam(`2026-12-0${day}T01:00:00Z`, `2026-12-0${day}T02:00:00Z`));
  const { coming, past } = splitExams(list, Date.parse("2026-12-02T12:00:00Z"));
  expect(coming).toEqual([list[2], list[3]]);
  expect(past).toEqual([list[1], list[0]]);
});

test("an exam from the calendar can be longer than a day and without a subject, as long as that stays", () => {
  const long = { ...exam("2026-12-01T01:00:00Z", "2026-12-03T01:00:00Z"), subjectId: null }, values = readExam(long, ZONE);
  expect(Object.values(examProblems(values, long)).filter(Boolean)).toEqual([]);
  expect(examProblems({ ...values, durationMin: "2000" }, long).durationMin).toBeDefined();
  expect(examProblems(readExam(null, ZONE), null)).toMatchObject({ subjectId: "Chọn môn học.", title: "Nhập tên kỳ thi.", durationMin: "Nhập số phút, từ 1 đến 1440." });
  expect(examInput({ durationMin: " 90 ", title: "Thi" })).toEqual({ durationMin: 90, title: "Thi" });
});

test("a decimal comma, a decimal point and a number that is being typed are all read", () => {
  expect(["8,5", "8.5", " 8,25 ", "8,", "10", "0"].map(decimal)).toEqual([8.5, 8.5, 8.25, 8, 10, 0]);
  expect(["", "8,555", "tám", "-1", "1,2,3", "1e1"].map(decimal)).toEqual([null, null, null, null, null, null]);
  expect([8.5, 10, 33.33].map(showNumber)).toEqual(["8,5", "10", "33,33"]);
});

const part = (name: string, weight: string, score = "", id?: string) => ({ ...(id && { id }), name, weight, score });
const saved = (more: Partial<SubjectGradesDTO> = {}): SubjectGradesDTO => ({ subjectId: "s", finalScore: null, parts: [], version: 1, ...more });

test("the result follows what is typed, before it is saved", () => {
  const live = (...parts: ReturnType<typeof part>[]) => liveResult({ mode: "parts", parts, finalScore: "" }, DEFAULT_BANDS);
  expect(live()).toBeNull();
  expect(live(part("Trong lớp", "10%", "9"), part("Giữa kỳ", "40", "7"), part("Cuối kỳ", "50"))).toEqual({ state: "open", needs: [{ band: "A", need: 9.6 }, { band: "B+", need: 8.6 }, { band: "B", need: 6.6 }] });
  expect(live(part("Giữa kỳ", "40"), part("Cuối kỳ", ""))).toEqual({ state: "incomplete", missing: 60 });
  expect(live(part("Giữa kỳ", "40", "85"))).toBe("wrong");
  expect(liveResult({ mode: "final", parts: [], finalScore: "8,5" }, DEFAULT_BANDS)).toEqual({ state: "final", score: 8.5, band: "A" });
});

test("what is sent: numbers, null for a part without a score, and no id of a part that is gone", () => {
  const values = { mode: "parts" as const, parts: [part("Giữa kỳ", "33,33", "8,5", "a"), part("Cuối kỳ", "66,67", "", "b")], finalScore: "" };
  expect(gradeInput(values, [{ id: "a" }])).toEqual({ mode: "parts", parts: [{ id: "a", name: "Giữa kỳ", weight: 33.33, score: 8.5 }, { name: "Cuối kỳ", weight: 66.67, score: null }] });
  expect(gradeProblems({ ...values, parts: [part(" ", "", "11")] })).toEqual({ "parts.0.name": "Nhập tên phần.", "parts.0.weight": "Nhập phần trăm.", "parts.0.score": "Nhập số từ 0 đến 10, ví dụ 8,5." });
  expect(gradeInput({ ...values, mode: "final" }, [])).toEqual({ mode: "final", finalScore: null });
});

test("the way of entering: parts for a subject that goes on, the final score for a finished one, and what a change loses", () => {
  expect(readGrades(saved(), false).mode).toBe("parts");
  expect(readGrades(saved(), true).mode).toBe("final");
  const withParts = saved({ parts: [{ id: "a", name: "Giữa kỳ", weight: 40, score: 0 }] }), withFinal = saved({ finalScore: 8 });
  expect(readGrades(withParts, true)).toMatchObject({ mode: "parts", parts: [{ weight: "40", score: "0" }] });
  expect(readGrades(withFinal, false)).toMatchObject({ mode: "final", finalScore: "8" });
  expect(lostBy({ ...readGrades(withParts, false), mode: "final" }, withParts)).toBe("parts");
  expect(lostBy({ ...readGrades(withFinal, false), mode: "parts" }, withFinal)).toBe("final");
  expect(lostBy(readGrades(withFinal, false), withFinal)).toBeUndefined();
});

test("a subject in one line names the next letter that can still be reached", () => {
  expect(brief(null)).toBe("Chưa có điểm");
  expect(brief({ state: "incomplete", missing: 40 })).toBe("Phần trăm: còn thiếu 40%");
  expect(brief({ state: "incomplete", missing: -10 })).toBe("Phần trăm: thừa 10%");
  expect(brief({ state: "open", needs: [{ band: "A", need: "impossible" }, { band: "B+", need: 9.1 }, { band: "B", need: "reached" }] })).toBe("Cần trung bình 9,1 để đạt B+");
  expect(brief({ state: "open", needs: [{ band: "A", need: "impossible" }, { band: "B", need: "reached" }] })).toBe("Đã chắc chắn đạt B");
  expect(brief({ state: "open", needs: [{ band: "A", need: "impossible" }] })).toBe("Không còn đạt được mức nào");
});

test("letters are sent as numbers, and an empty field is pointed out", () => {
  expect(bandInput({ bands: [{ label: "C", min: "5,5" }] })).toEqual({ bands: [{ label: "C", min: 5.5 }] });
  expect(bandProblems({ bands: [{ label: "", min: "" }] })).toEqual({ "bands.0.label": "Nhập tên mức.", "bands.0.min": "Nhập mốc điểm." });
});

test("the last day follows the period, until the person picks one", () => {
  expect(endOfPeriod("week", "2026-12-24", 1)).toBe("2026-12-27"); // a Thursday; the week starts on Monday
  expect(endOfPeriod("week", "2026-12-24", 0)).toBe("2026-12-26");
  expect(endOfPeriod("week", "2026-12-27", 1)).toBe("2026-12-27");
  expect(["2026-02-10", "2026-12-31", "2028-02-29"].map((day) => endOfPeriod("month", day, 1))).toEqual(["2026-02-28", "2026-12-31", "2028-02-29"]);
  expect(endOfPeriod("year", "2026-12-24", 1)).toBe("2026-12-31");
  const values = readGoal(null, "2026-12-24", 1);
  expect(changePeriod(values, "month", "2026-12-24", 1)).toEqual({ period: "month", dueOn: "2026-12-31" });
  expect(changePeriod({ ...values, dueOn: "2027-01-15" }, "month", "2026-12-24", 1)).toEqual({ period: "month" });
});

test("a choice that is taken back is no change, and the last day is told in words", () => {
  expect(without(withId(["b"], "a"), ["a"])).toEqual(["b"]);
  expect(withId(["b"], "a")).toEqual(["a", "b"]);
  expect(["2026-12-20", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-31"].map((day) => dueText(day, "2026-12-24")))
    .toEqual(["Hạn CN, 20/12 · trễ 4 ngày", "Hạn hôm qua · trễ 1 ngày", "Hạn hôm nay", "Hạn ngày mai", "Hạn T5, 31/12 · còn 7 ngày"]);
});

test("the reason for the order is said once for a run of tasks", () => {
  const tasks = (["due", "due", "priority", "order", "unfinished", null] as const).map((reason) => ({ reason }));
  expect(tasks.map((_, i) => whyFirst(tasks, i))).toEqual(["Đứng trước vì hạn sớm hơn", undefined, "Đứng trước vì ưu tiên cao hơn", "Đứng trước vì được thêm trước", undefined, undefined]);
});
