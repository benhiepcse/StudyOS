import { expect, test } from "vitest";
import { afterDue, readBlock, taskInput, taskValue } from "@/modules/calendar/form";
import { draftSession, sessionMinutes } from "@/modules/calendar/calendarView";
import type { UnscheduledItem } from "@/modules/calendar/domain";
import { agendaDay, calendarFilters, daysText, hubItems, meetingInput, meetingProblems, orderOf, peopleColors, plannedDays, readMeeting, shiftedDue, shiftedPlan } from "@/modules/hub-tasks/calendar-view";
import type { HubEventDTO, HubTaskDTO, SprintDTO, WorkDTO } from "@/modules/hub-tasks/domain";
import { hubTaskInput, hubTaskProblems, readHubTask } from "@/modules/hub-tasks/form";
import { ALL, BACKLOG, type Filters } from "@/modules/hub-tasks/plan";

const VN = "Asia/Ho_Chi_Minh", NOW = Date.parse("2035-01-10T03:00:00Z");
const task = (id: string, more: Partial<HubTaskDTO> = {}): HubTaskDTO => ({
  id, title: id, description: null, priority: "medium", status: "todo", blockedReason: null, sprintId: null, dueAt: null, estimatedMin: null, plannedStartAt: null, plannedEndAt: null,
  points: null, needsReassignment: false, assignees: [], labelIds: [], partsDone: 0, partsTotal: 0, waitsFor: [], openDeps: 0, linkCount: 0, fileCount: 0, commentCount: 0, createdBy: null, createdAt: "", completedAt: null, version: 1, ...more,
});
const sprint = (id: string, state: SprintDTO["state"] = "active"): SprintDTO => ({ id, name: id, goal: null, startOn: "2035-01-08", endOn: "2035-01-21", state, startedAt: null, completedAt: null, summary: null, retro: null, createdAt: "", version: 1 });
const meeting: HubEventDTO = { id: "m", hubId: "h", title: "Chốt mạch", startAt: "2035-01-09T16:30:00.000Z", endAt: "2035-01-09T17:30:00.000Z", location: null, link: "https://meet.google.com/abc", createdBy: null, version: 2 };
const work = (more: Partial<WorkDTO> = {}): WorkDTO => ({ tasks: [], sprints: [], labels: [], milestones: [], ...more });
const every: Filters = { sprint: ALL, who: [], priority: [], label: [] };
const keys = (data: WorkDTO, filters = every, meetings = [meeting]) => hubItems(data, meetings, filters, NOW, VN).map(({ key }) => key);
// 08/01 09:00 to 11/01 00:00 in Vietnam: three days
const planned = { plannedStartAt: "2035-01-08T02:00:00.000Z", plannedEndAt: "2035-01-10T17:00:00.000Z" };

test("a task has one item for its planned days and one for its due date, by the days of the person who looks", () => {
  const items = hubItems(work({ tasks: [task("a", { ...planned, dueAt: "2035-01-09T17:30:00.000Z", assignees: [{ userId: "an", isPrimary: true, done: false }] }), task("b")] }), [], every, NOW, VN);
  expect(items).toMatchObject([
    { key: "planned:a", from: "2035-01-08", to: "2035-01-10", who: ["an"], late: false },
    { key: "deadline:a", from: "2035-01-10", to: "2035-01-10", time: "00:30", late: true },
  ]);
  expect(hubItems(work({ tasks: [task("a", { status: "done", dueAt: "2035-01-09T17:30:00.000Z" })] }), [], every, NOW, VN)).toMatchObject([{ done: true, late: false }]);
  expect(plannedDays("2035-01-08T02:00:00Z", "2035-01-08T03:00:00Z", VN)).toEqual({ from: "2035-01-08", to: "2035-01-08" });
});

test("filters hide tasks; meetings and milestones are everybody's; a sprint also hides the other sprints", () => {
  const data = work({
    tasks: [task("a", { ...planned, sprintId: "s1", priority: "high", assignees: [{ userId: "an", isPrimary: true, done: false }] }), task("b", { dueAt: "2035-01-12T10:00:00.000Z" })],
    sprints: [sprint("s1"), sprint("s2", "upcoming")], milestones: [{ id: "x", title: "Nộp", dueOn: "2035-01-15", doneAt: null, version: 1 }],
  });
  expect(keys(data)).toEqual(["sprint:s1", "sprint:s2", "planned:a", "deadline:b", "milestone:x", "meeting:m"]);
  expect(keys(data, { ...every, who: ["an"] })).toEqual(["sprint:s1", "sprint:s2", "planned:a", "milestone:x", "meeting:m"]);
  expect(keys(data, { ...every, priority: ["medium"] })).toEqual(["sprint:s1", "sprint:s2", "deadline:b", "milestone:x", "meeting:m"]);
  expect(keys(data, { ...every, sprint: "s1" })).toEqual(["sprint:s1", "planned:a", "milestone:x", "meeting:m"]);
  expect(keys(data, { ...every, sprint: BACKLOG })).toEqual(["deadline:b", "milestone:x", "meeting:m"]);
});

test("without a choice the calendar shows every sprint, where the board shows the one that runs", () => {
  const read = (query: string) => calendarFilters(new URLSearchParams(query), [sprint("s1")]);
  expect(read("").sprint).toBe(ALL);
  expect(read("sprint=gone").sprint).toBe(ALL);
  expect(read("sprint=s1&who=an&priority=high,x")).toEqual({ sprint: "s1", who: ["an"], priority: ["high"], label: [] });
  expect(read("sprint=backlog").sprint).toBe(BACKLOG);
});

test("dragging moves days and keeps the hours", () => {
  expect(shiftedPlan(task("a", planned), 3, VN)).toEqual({ start: { date: "2035-01-11", time: "09:00" }, end: { date: "2035-01-14", time: "00:00" } });
  expect(shiftedDue("2035-01-31T16:59:00.000Z", 1, VN)).toEqual({ date: "2035-02-01", time: "23:59" });
});

test("order, days in words, and the first day in an agenda", () => {
  const items = hubItems(work({ tasks: [task("a", { ...planned, dueAt: "2035-01-08T02:00:00.000Z" })], sprints: [sprint("s1")] }), [meeting], every, NOW, VN);
  expect([...items].sort((a, b) => (orderOf(a) < orderOf(b) ? -1 : 1)).map(({ kind }) => kind)).toEqual(["sprint", "deadline", "planned", "meeting"]);
  expect(daysText("2035-01-08", "2035-01-10")).toBe("T2, 08/01 – T4, 10/01");
  expect(daysText("2035-01-08", "2035-01-08")).toBe("T2, 08/01");
  expect(agendaDay(items[0]!, "2035-01-15")).toBe("2035-01-15");
  expect(agendaDay(items[0]!, "2035-01-01")).toBe("2035-01-08");
});

test("everybody has the same colour on every machine, whatever the order of the list", () => {
  const one = (userId: string, joinedAt: string) => ({ userId, name: userId, status: "active" as const, joinedAt, leftAt: null });
  const crowd = [one("an", "2035-01-01T00:00:00Z"), one("binh", "2035-01-02T00:00:00Z")];
  expect(peopleColors(crowd)).toEqual(peopleColors([...crowd].reverse()));
  expect(new Set(peopleColors(crowd).values()).size).toBe(2);
});

test("a meeting: what the form shows, refuses and sends", () => {
  const values = readMeeting(meeting, VN);
  expect(values).toEqual({ title: "Chốt mạch", location: "", link: "https://meet.google.com/abc", start: { date: "2035-01-09", time: "23:30" }, end: { date: "2035-01-10", time: "00:30" } });
  expect(Object.values(meetingProblems(values)).filter(Boolean)).toEqual([]);
  expect(meetingProblems({ ...values, title: " ", link: "javascript:alert(1)" })).toMatchObject({ title: "Nhập tên buổi họp.", link: expect.stringContaining("Địa chỉ này chưa đúng") });
  expect(meetingInput({ link: "zoom.us/j/1" }, values)).toEqual({ link: "https://zoom.us/j/1" });
  expect(meetingInput({ link: " " }, values)).toEqual({ link: null });
  const end = { date: "", time: "23:45" };
  expect(meetingInput({ end }, { ...values, end })).toEqual({ start: values.start, end: { date: "2035-01-09", time: "23:45" } });
});

test("the planned days in the form of a task: the hours stay, both days or neither, 31 days at most", () => {
  const values = readHubTask(task("a", planned), VN);
  expect(values.planned).toEqual({ start: { date: "2035-01-08", time: "09:00" }, end: { date: "2035-01-10", time: "23:59" } });
  const plan = (from: string, to: string, times = ["", ""]) => ({ start: { date: from, time: times[0]! }, end: { date: to, time: times[1]! } });
  const input = (value: typeof values.planned) => hubTaskInput({ planned: value }, false).planned;
  expect(input(plan("2035-01-08", "2035-01-09"))).toEqual(plan("2035-01-08", "2035-01-09", ["00:00", "23:59"]));
  expect(input(plan("2035-01-08", "2035-01-08", ["15:00", "10:00"]))).toEqual(plan("2035-01-08", "2035-01-08", ["00:00", "23:59"]));
  expect(input(plan("", ""))).toBeNull();
  const problem = (from: string, to: string) => Object.values(hubTaskProblems({ ...values, planned: plan(from, to) })).filter(Boolean);
  expect(problem("", "")).toEqual([]);
  expect(problem("2035-01-01", "2035-01-31")).toEqual([]);
  expect(problem("2035-01-01", "2035-02-01")).toEqual(["Khoảng dự kiến dài tối đa 31 ngày."]);
  expect(problem("2035-01-08", "2035-01-07")).toEqual(["Ngày kết thúc phải từ ngày bắt đầu trở đi."]);
  expect(problem("2035-01-08", "")).toHaveLength(1);
});

test("a session for a task of a hub, how long it is, and when it ends too late", () => {
  const hub = { id: "h", name: "Đồ án", color: "hub" as const };
  const waiting: UnscheduledItem = { source: "hub_task", id: "t", title: "Vẽ mạch", priority: "medium", dueAt: null, estimatedMin: 100, remainingMin: null, subjectId: null, color: "hub", hub, version: 1 };
  expect(taskInput(taskValue(waiting))).toEqual({ hubTaskId: "t" });
  expect(taskInput(taskValue({ ...waiting, source: "task" }))).toEqual({ taskId: "t" });
  expect(draftSession(waiting)).toMatchObject({ taskId: null, hubTaskId: "t", hub, kind: "block" });
  expect([[null, null], [100, null], [5, null], [900, null], [900, 45]].map(([estimatedMin, remainingMin]) => sessionMinutes({ estimatedMin: estimatedMin!, remainingMin: remainingMin! }))).toEqual([60, 105, 30, 180, 45]);
  const at = (date: string, start: string, end: string) => afterDue({ ...readBlock(null, VN), date, start, end }, "2035-01-10T16:59:00.000Z", VN); // 23:59
  expect(at("2035-01-10", "22:00", "23:00")).toBe(false);
  expect(at("2035-01-10", "23:00", "00:00")).toBe(false); // the last minute still counts
  expect(at("2035-01-10", "23:00", "00:30")).toBe(true);
  expect(at("2035-01-11", "08:00", "")).toBe(false); // not filled in yet
});
