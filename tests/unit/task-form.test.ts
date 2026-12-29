import { describe, expect, test } from "vitest";
import type { TaskDTO } from "@/modules/tasks/domain";
import { firstDay, readTask, repeatTotal, taskInput, taskProblems, taskSummary } from "@/modules/tasks/form";

const TASK: TaskDTO = {
  id: "t", title: "Ôn tập", description: null, subjectId: null, priority: "medium", status: "todo", dueAt: "2026-12-28T16:59:00.000Z",
  estimatedMin: 90, remainingMin: 60, splitAllowed: true, progressPct: 0, completedAt: null, repeat: null, checklist: [], version: 3,
};
const values = readTask(TASK, "Asia/Ho_Chi_Minh");

describe("the task form", () => {
  test("shows the due date in the time zone of the profile", () => {
    expect(values.due).toEqual({ date: "2026-12-28", time: "23:59" });
    expect(readTask(TASK, "Asia/Tokyo").due).toEqual({ date: "2026-12-29", time: "01:59" });
    expect(readTask(null, "Asia/Tokyo", "s").subjectId).toBe("s");
  });

  test("sends the due date as day and time, and an empty one as null", () => {
    expect(taskInput({ due: { date: "2026-12-30", time: "" } }, values, false)).toEqual({ due: { date: "2026-12-30" } });
    expect(taskInput({ due: { date: "2026-12-30", time: "08:00" } }, values, false)).toEqual({ due: { date: "2026-12-30", time: "08:00" } });
    expect(taskInput({ due: { date: "", time: "" }, subjectId: "none" }, values, false)).toEqual({ due: null, subjectId: null });
  });

  test("a new estimate goes with the remaining time that was on the screen; no estimate clears both", () => {
    expect(taskInput({ estimatedMin: "120" }, { ...values, estimatedMin: "120", remainingMin: "90" }, false)).toEqual({ estimatedMin: 120, remainingMin: 90 });
    expect(taskInput({ estimatedMin: "", remainingMin: "" }, { ...values, estimatedMin: "", remainingMin: "" }, false)).toEqual({ estimatedMin: null });
  });

  test("a new task has no progress and no remaining time to send", () => {
    const empty = readTask(null, "Asia/Tokyo");
    expect(taskInput(empty, empty, true)).toEqual({ repeat: null, title: "", description: "", subjectId: null, priority: "medium", due: null, estimatedMin: null, splitAllowed: true });
  });

  test("points out a missing name, a time without a day and numbers that are none", () => {
    const wrong = Object.entries(taskProblems({ ...values, title: " ", due: { date: "", time: "08:00" }, estimatedMin: "1,5", progressPct: "" })).filter(([, text]) => text);
    expect(wrong.map(([field]) => field)).toEqual(["title", "due.date", "estimatedMin", "progressPct"]);
    expect(Object.values(taskProblems(values)).filter(Boolean)).toEqual([]);
    // The remaining time is asked for only where it can be filled in.
    const missing = { ...values, remainingMin: "" };
    expect(taskProblems(missing).remainingMin).toBeTruthy();
    expect(taskProblems(missing, true).remainingMin).toBeUndefined();
  });
});

describe("a new task in steps", () => {
  const today = "2026-12-28"; // a Monday
  const of = (more: Partial<typeof values>) => ({ ...readTask(null, "Asia/Ho_Chi_Minh"), title: "Toán", ...more });
  const weekly = (days: number[], until?: string) => ({ kind: "weekly" as const, days, until });
  const start = (date: string) => ({ date, time: "" });
  const wrong = (more: Partial<typeof values>) => Object.entries(taskProblems(of(more), true, today)).filter(([, text]) => text).map(([field]) => field);

  test("points out a start in the past, an end before it, and days that hold no session", () => {
    expect(wrong({ due: start(today), repeat: { kind: "daily", until: "2027-01-24" }, estimatedMin: "120" })).toEqual([]);
    expect(wrong({ due: start(today), repeat: { kind: "daily" } })).toEqual([]);
    expect(wrong({ due: start(""), repeat: { kind: "daily" } })).toEqual(["due.date"]);
    expect(wrong({ due: start("2026-12-27"), repeat: { kind: "daily" } })).toEqual(["due.date"]);
    expect(wrong({ due: start("2026-12-30"), repeat: { kind: "daily", until: today } })).toEqual(["repeat.until"]);
    expect(wrong({ due: start(today), repeat: weekly([0], "2026-12-30") })).toEqual(["repeat.until"]);
    expect(wrong({ due: start(today), repeat: { kind: "daily" }, estimatedMin: "0" })).toEqual(["estimatedMin"]);
  });

  test("is told in one sentence, with the number of sessions and hours", () => {
    expect(taskSummary(of({}), today)).toBe("Làm một lần, chưa có hạn.");
    expect(taskSummary(of({ due: start("2026-12-29") }), today)).toBe("Làm một lần, hạn 23:59 ngày mai.");
    expect(taskSummary(of({ due: start(today), repeat: { kind: "daily", until: "2027-01-24" }, estimatedMin: "120" }), today)).toBe("Mỗi ngày, mỗi buổi 2 giờ, từ hôm nay đến 24/01/2027. 28 buổi, tổng 56 giờ.");
    expect(taskSummary(of({ due: start(today), repeat: weekly([4, 2]), estimatedMin: "90" }), today)).toBe("Thứ Ba, Thứ Năm hằng tuần, mỗi buổi 1 giờ 30 phút, từ ngày mai.");
    expect(firstDay(of({ due: start(today), repeat: weekly([]) }))).toBeNull();
    expect(repeatTotal(of({ due: start(today), repeat: weekly([2, 4], "2027-01-07") }))).toBe("4 buổi");
  });
});
