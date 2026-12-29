import { describe, expect, it, vi } from "vitest";
import type { HubTaskDTO, SprintDTO } from "@/modules/hub-tasks/domain";
import { hubTaskInput, hubTaskProblems, readHubTask } from "@/modules/hub-tasks/form";
import { gathered } from "@/modules/hub-tasks/fresh";
import { ALL, applyMove, BACKLOG, byStatus, mayProgress, nextSprint, NOBODY, outsideSprint, placeIn, readFilters, shortDue, shows, slotOf, spanText, sprintCounts,
  sprintOrder, stepSlot, timeLeft } from "@/modules/hub-tasks/plan";
import type { MemberDTO } from "@/modules/hubs/domain";

const VN = "Asia/Ho_Chi_Minh", NY = "America/New_York";
const task = (id: string, more: Partial<HubTaskDTO> = {}): HubTaskDTO => ({
  id, title: id, description: null, priority: "medium", status: "todo", blockedReason: null, sprintId: null, dueAt: null, estimatedMin: null, plannedStartAt: null,
  plannedEndAt: null, points: null, needsReassignment: false, assignees: [], labelIds: [], partsDone: 0, partsTotal: 0, waitsFor: [], openDeps: 0, linkCount: 0, fileCount: 0,
  commentCount: 0, createdBy: null, createdAt: "2026-12-01T00:00:00.000Z", completedAt: null, version: 1, ...more,
});
const sprint = (id: string, more: Partial<SprintDTO> = {}): SprintDTO => ({
  id, name: id, goal: null, startOn: "2026-12-21", endOn: "2027-01-03", state: "upcoming", startedAt: null, completedAt: null, summary: null, retro: null,
  createdAt: "2026-12-01T00:00:00.000Z", version: 1, ...more,
});
const person = (userId: string, status: MemberDTO["status"] = "active"): MemberDTO => ({ userId, name: userId, status, joinedAt: "", leftAt: null });
const does = (userId: string, done = false) => ({ userId, isPrimary: false, done });
const ids = (tasks: HubTaskDTO[]) => tasks.map(({ id }) => id).join("");

describe("di chuyển", () => {
  const list = [task("a"), task("b", { status: "in_progress" }), task("c"), task("d", { status: "in_progress", sprintId: "s" })];
  it("đứng ngay trước thẻ đích, ở cột mới", () => {
    const after = applyMove(list, { id: "a", status: "in_progress", before: "d" });
    expect(ids(after)).toBe("bcad");
    expect(after[2]!.status).toBe("in_progress");
    expect(list[0]!.status).toBe("todo");
  });
  it("thẻ đích đã mất, hoặc không còn ở cột hay Sprint đó, thì đứng cuối; thẻ không còn thì không đổi gì", () => {
    expect(ids(applyMove(list, { id: "a", status: "in_progress", before: "x" }))).toBe("bcda");
    expect(ids(applyMove(list, { id: "a", status: "in_progress", before: "c" }))).toBe("bcda");
    expect(ids(applyMove(list, { id: "a", sprintId: null, before: "d" }))).toBe("bcda");
    expect(ids(applyMove(list, { id: "d", before: "a" }))).toBe("dabc");
    expect(applyMove(list, { id: "x", before: null })).toBe(list);
  });
  it("Sprint null là Backlog, còn không gửi là giữ nguyên; sang Xong thì hết bị chặn", () => {
    expect(applyMove(list, { id: "d", sprintId: null, before: null }).at(-1)!.sprintId).toBe(null);
    expect(applyMove(list, { id: "d", status: "todo", before: null }).at(-1)!.sprintId).toBe("s");
    const blocked = [task("a", { blockedReason: "chờ", needsReassignment: true })];
    expect(applyMove(blocked, { id: "a", status: "done", before: null })[0]).toMatchObject({ blockedReason: null, needsReassignment: false });
  });
  it("làm lại lệnh trên bản đã có nó thì không đổi thứ tự", () => {
    const move = { id: "a", status: "in_progress", before: "d" } as const;
    expect(ids(applyMove(applyMove(list, move), move))).toBe(ids(applyMove(list, move)));
  });
});

describe("nhấc thẻ bằng bàn phím", () => {
  const groups = byStatus([task("a"), task("b"), task("c"), task("d", { status: "in_progress" }), task("e", { status: "in_progress" })]);
  const press = (id: string, keys: string[], stacked: boolean) => {
    const { group, before } = keys.reduce((slot, key) => stepSlot(groups, id, slot, `Arrow${key}`, stacked), slotOf(groups, id)!);
    return `${group}:${before}`;
  };
  it("các cột: lên xuống trong cột, trái phải giữ nguyên độ cao", () => {
    expect(press("a", ["Down"], false)).toBe("todo:c");
    expect(press("a", ["Down", "Down", "Down"], false)).toBe("todo:null");
    expect(press("b", ["Up", "Up"], false)).toBe("todo:a");
    expect(press("b", ["Right"], false)).toBe("in_progress:e");
    expect(press("a", ["Right", "Right"], false)).toBe("review:null");
    expect(press("a", ["Left"], false)).toBe("todo:b");
    expect(press("a", ["Right", "Left"], false)).toBe("todo:b");
  });
  it("các nhóm xếp dọc: đi hết nhóm này thì sang nhóm kế", () => {
    expect(press("c", ["Down"], true)).toBe("in_progress:d");
    expect(press("d", ["Up"], true)).toBe("todo:null");
    expect(press("a", ["Up"], true)).toBe("todo:b");
  });
  it("vị trí được đếm khi không tính thẻ đang nhấc", () => {
    expect(placeIn(groups, "a", { group: "todo", before: null }).index).toBe(2);
    expect(placeIn(groups, "a", { group: "in_progress", before: "e" }).index).toBe(1);
  });
});

describe("bộ lọc", () => {
  const sprints = [sprint("s1", { state: "completed" }), sprint("s2", { state: "active" })];
  const read = (query: string, list = sprints) => readFilters(new URLSearchParams(query), list);
  it("mặc định là Sprint đang chạy, không có thì mọi task; mã lạ thì bỏ qua", () => {
    expect([read("").sprint, read("", []).sprint, read("sprint=all").sprint, read("sprint=s1").sprint, read("sprint=zz").sprint]).toEqual(["s2", ALL, ALL, "s1", "s2"]);
    expect(read("priority=high,xx&who=a,b")).toMatchObject({ priority: ["high"], who: ["a", "b"] });
  });
  it("lọc theo Backlog, người và ưu tiên", () => {
    const list = [task("a", { assignees: [does("an")] }), task("b", { sprintId: "s2", priority: "high" }), task("c", { assignees: [does("bình")] })];
    const seen = (more: object) => ids(list.filter(shows({ sprint: ALL, who: [], priority: [], label: [], ...more })));
    expect([seen({}), seen({ sprint: BACKLOG }), seen({ who: ["an", NOBODY] }), seen({ priority: ["high"], who: ["an"] })]).toEqual(["abc", "ac", "ab", ""]);
  });
  it("lọc theo nhãn: có một trong các nhãn đã chọn; nhãn đã xóa thì bỏ qua", () => {
    const list = [task("a", { labelIds: ["x"] }), task("b", { labelIds: ["y", "z"] }), task("c")];
    const labels = ["x", "y"].map((id) => ({ id, name: id, color: "hub" as const, version: 1 }));
    const seen = (query: string) => ids(list.filter(shows(readFilters(new URLSearchParams(query), [], labels))));
    expect([seen("label=x"), seen("label=y,x"), seen("label=gone"), seen("label=gone,y")]).toEqual(["a", "ab", "abc", "b"]);
  });
});

it("chỉ người làm còn ở trong nhóm mới giữ task", () => {
  const members = [person("an"), person("bình"), person("chi", "left")];
  const may = (...list: ReturnType<typeof does>[]) => mayProgress(task("t", { assignees: list }), "an", members);
  expect([may(), may(does("an"), does("bình")), may(does("bình")), may(does("chi", true)), may(does("chi", true), does("bình"))]).toEqual([true, true, false, true, false]);
});

describe("ngày và Sprint", () => {
  it("hạn theo múi giờ của người xem", () => {
    const late = task("a", { dueAt: "2027-01-03T18:00:00.000Z" }); // 01:00 ngày 4 ở Việt Nam, 13:00 ngày 3 ở New York
    expect([outsideSprint(late, sprint("s"), VN), outsideSprint(late, sprint("s"), NY), outsideSprint({ ...late, status: "done" }, sprint("s"), VN)]).toEqual([true, false, false]);
    const now = Date.parse("2027-01-03T18:30:00.000Z");
    expect([shortDue(late.dueAt!, now, VN), shortDue("2027-02-05T10:00:00Z", now, VN), shortDue("2026-02-05T10:00:00Z", now, VN)]).toEqual(["Hôm nay", "05/02", "05/02/2026"]);
  });
  it("khoảng ngày và số ngày còn lại", () => {
    expect(spanText({ startOn: "2027-01-04", endOn: "2027-01-17" }, "2027-01-01")).toBe("04/01 – 17/01");
    expect(spanText({ startOn: "2027-01-04", endOn: "2027-01-17" }, "2026-12-30")).toBe("04/01 – 17/01/2027");
    expect(spanText(sprint("s"), "2027-01-01")).toBe("21/12/2026 – 03/01/2027");
    expect(["2027-01-02", "2027-01-03", "2027-01-05"].map((day) => timeLeft("2027-01-03", day).text)).toEqual(["Còn 1 ngày", "Ngày cuối", "Quá 2 ngày"]);
  });
  it("số liệu, thứ tự và Sprint kế tiếp", () => {
    const list = [task("a", { sprintId: "s", status: "done", points: 3 }), task("b", { sprintId: "s", points: 5 }), task("c")];
    expect(sprintCounts(sprint("s"), list)).toEqual({ total: 2, done: 1, points: 8, donePoints: 3 });
    const frozen = { total: 9, done: 4, points: 0, donePoints: 0 };
    expect(sprintCounts(sprint("s", { summary: frozen }), list)).toEqual(frozen);
    const { open, completed } = sprintOrder([sprint("1", { state: "completed" }), sprint("2", { state: "completed" }), sprint("3"), sprint("4", { state: "active" })]);
    expect([open.map(({ id }) => id), completed.map(({ id }) => id)]).toEqual([["4", "3"], ["2", "1"]]);
    expect(nextSprint([sprint("1")], "2026-12-24")).toEqual({ name: "Sprint 2", startOn: "2027-01-04", endOn: "2027-01-17" });
    expect(nextSprint([], "2026-12-24")).toEqual({ name: "Sprint 1", startOn: "2026-12-24", endOn: "2027-01-06" });
  });
});

it("form đọc và gửi đúng dạng của API", () => {
  const values = readHubTask(task("a", { dueAt: "2026-12-27T16:59:00.000Z", points: 0, assignees: [{ userId: "an", isPrimary: true, done: true }] }), VN);
  expect(values).toMatchObject({ due: { date: "2026-12-27", time: "23:59" }, points: "0", sprint: BACKLOG, assignees: [{ userId: "an", isPrimary: true }] });
  expect(hubTaskInput({ due: { date: "", time: "" }, points: " ", estimatedMin: "90" }, false)).toEqual({ due: null, points: null, estimatedMin: 90 });
  expect(hubTaskInput({ title: "x", sprint: "s", blockedReason: "" }, true)).toEqual({ title: "x", sprintId: "s" });
  expect(hubTaskProblems({ ...values, title: " ", points: "101", estimatedMin: "1h" })).toMatchObject({ title: "Nhập tên task.", points: "Nhập một số từ 0 đến 100.", estimatedMin: "Nhập số phút, ví dụ 90." });
});

describe("gộp các lần tải lại", () => {
  it("các lần gọi sát nhau dùng chung một yêu cầu, và lần gọi giữa chừng nhận bản đọc sau nó", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const load = gathered(async () => { const n = ++calls; await new Promise((done) => setTimeout(done, 500)); return n; }, 100);
    const first = load("h");
    await vi.advanceTimersByTimeAsync(200);
    const late = [load("h"), load("h")]; // lần đầu còn đang chạy
    await vi.advanceTimersByTimeAsync(2000);
    expect(await Promise.all([first, ...late])).toEqual([1, 2, 2]);
    const again = [load("h"), load("h"), load("other")];
    await vi.advanceTimersByTimeAsync(2000);
    expect(new Set(await Promise.all(again)).size).toBe(2);
    expect(calls).toBe(4);
    vi.useRealTimers();
  });
  it("một lần hỏng không chặn lần sau", async () => {
    let calls = 0;
    const load = gathered(async () => { if (++calls === 1) throw new Error("mất mạng"); return calls; }, 1);
    await expect(load("h")).rejects.toThrow("mất mạng");
    expect(await load("h")).toBe(2);
  });
});
