import { describe, expect, test } from "vitest";
import type { TaskDTO } from "@/modules/tasks/domain";
import { readTask, taskInput, taskProblems } from "@/modules/tasks/form";

const TASK: TaskDTO = {
  id: "t", title: "Ôn tập", description: null, subjectId: null, priority: "medium", status: "todo", dueAt: "2026-12-28T16:59:00.000Z",
  estimatedMin: 90, remainingMin: 60, splitAllowed: true, progressPct: 0, completedAt: null, checklist: [], version: 3,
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
    expect(taskInput(empty, empty, true)).toEqual({ title: "", description: "", subjectId: null, priority: "medium", due: null, estimatedMin: null, splitAllowed: true });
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
