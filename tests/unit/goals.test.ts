import { expect, test } from "vitest";
import { orderTasks } from "@/modules/goals/domain";
import type { TaskPriority, TaskStatus } from "@/modules/tasks/domain";

const GOAL_DUE = "2030-01-20T16:59:00.000Z";
const task = (id: string, dueAt: string | null, priority: TaskPriority = "medium", status: TaskStatus = "todo") =>
  ({ id, dueAt, priority, status });
const order = (...tasks: ReturnType<typeof task>[]) => orderTasks(tasks, GOAL_DUE).map(({ id, reason }) => [id, reason]);

test("chưa xong trước, rồi deadline, rồi ưu tiên, rồi thứ tự có sẵn", () => {
  expect(order(
    task("xong", "2030-01-01T00:00:00.000Z", "high", "completed"),
    task("sau", "2030-02-01T00:00:00.000Z", "high"),
    task("vừa 1", null),
    task("vừa 2", null, "medium", "blocked"),
    task("gấp", null, "high"),
    task("sớm", "2030-01-10T00:00:00.000Z", "low"),
  )).toEqual([
    ["sớm", "due"], ["gấp", "priority"], ["vừa 1", "order"], ["vừa 2", "due"], ["sau", "unfinished"], ["xong", null],
  ]);
});

test("task không có deadline dùng deadline của mục tiêu", () => {
  expect(order(task("trống", null), task("trước", "2030-01-20T16:58:00.000Z"))).toEqual([["trước", "due"], ["trống", null]]);
  expect(order(task("trống", null, "low"), task("cùng lúc", GOAL_DUE))).toEqual([["cùng lúc", "priority"], ["trống", null]]);
});

test("không sửa mảng gốc; mảng rỗng và chỉ một task", () => {
  const tasks = [task("b", null, "low"), task("a", null, "high")];
  orderTasks(tasks, GOAL_DUE);
  expect(tasks.map(({ id }) => id)).toEqual(["b", "a"]);
  expect(order()).toEqual([]);
  expect(order(task("a", null))).toEqual([["a", null]]);
});
