import { describe, expect, it } from "vitest";
import {
  isOverdue,
  remainingAfterEstimate,
  reopenStatus,
  TASK_STATUSES,
  type TaskStatus,
  transition,
} from "@/modules/tasks/domain";

describe("chuyển trạng thái", () => {
  it("đúng bảng ở mục 3.3 của spec", () => {
    const allowed: Record<TaskStatus, TaskStatus[]> = {
      todo: ["in_progress", "blocked", "completed"],
      in_progress: ["todo", "blocked", "completed"],
      blocked: ["todo", "in_progress", "completed"],
      completed: ["todo", "in_progress"], // mở lại
    };
    for (const from of TASK_STATUSES) {
      expect({ from, to: TASK_STATUSES.filter((to) => transition(from, to)) }).toEqual({ from, to: allowed[from] });
    }
  });

  it("mở lại theo tiến độ cũ", () => {
    expect(reopenStatus(0)).toBe("todo");
    expect(reopenStatus(1)).toBe("in_progress");
    expect(reopenStatus(40)).toBe("in_progress");
    expect(reopenStatus(100)).toBe("in_progress");
  });
});

it.each([
  [null, null, 60, 60], // đặt lần đầu
  [60, 20, 90, 50],
  [60, 20, 50, 10],
  [90, 20, 30, 0],
  [60, 0, 90, 30],
  [60, 90, 60, 90], // đã sửa tay lớn hơn ước lượng
  [60, 20, null, null],
  [null, null, null, null],
])("ước lượng %j, còn lại %j, ước lượng mới %j → còn lại %j", (estimated, remaining, next, expected) => {
  expect(remainingAfterEstimate({ estimated, remaining }, next)).toBe(expected);
});

it("quá hạn: đã qua hạn và chưa xong", () => {
  const now = Temporal.Instant.from("2026-12-25T17:00:00Z");
  const at = (dueAt: string | null, status: TaskStatus = "todo") => isOverdue({ dueAt, status }, now);
  expect(at("2026-12-25T16:59:59.999Z")).toBe(true);
  expect(at("2026-12-25T16:59:59Z", "blocked")).toBe(true);
  expect(at("2026-12-25T17:00:00Z")).toBe(false); // đúng hạn
  expect(at("2026-12-25T23:59:00+07:00")).toBe(true);
  expect(at("2026-12-25T16:00:00Z", "completed")).toBe(false);
  expect(at(null)).toBe(false);
});
