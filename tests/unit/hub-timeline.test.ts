import { describe, expect, it } from "vitest";
import type { HubTaskDTO, SprintDTO } from "@/modules/hub-tasks/domain";
import { dragged, lanesOf, lengthOf, linkPath, loopText, momentsFor, monthsOf, openWaits, placeOf, plannedSpan, startedEarly, waitPath, weeksOf, windowOf } from "@/modules/hub-tasks/timeline";

const VN = "Asia/Ho_Chi_Minh", NY = "America/New_York";
const plan = (start: string | null, end: string | null) => ({ plannedStartAt: start, plannedEndAt: end });
const task = (id: string, more: Partial<HubTaskDTO> = {}) => ({ id, title: id.toUpperCase(), status: "todo", waitsFor: [], ...more }) as HubTaskDTO;
const span = (from: string, to: string) => ({ from, to });

describe("ngày dự kiến", () => {
  it("theo múi giờ của người xem; kết thúc lúc nửa đêm là hết ngày hôm trước", () => {
    expect(plannedSpan(plan(null, null), VN)).toBeNull();
    const one = plan("2027-01-04T17:00:00.000Z", "2027-01-07T17:00:00.000Z"); // 00:00 ngày 5 đến 00:00 ngày 8 ở VN
    expect(plannedSpan(one, VN)).toEqual(span("2027-01-05", "2027-01-07"));
    expect(plannedSpan(one, NY)).toEqual(span("2027-01-04", "2027-01-07"));
  });
  it("giữ giờ đang có, chưa có thì là trọn ngày", () => {
    const next = span("2027-01-10", "2027-01-12");
    expect(momentsFor(next, plan(null, null), VN)).toEqual({ start: { date: "2027-01-10", time: "00:00" }, end: { date: "2027-01-12", time: "23:59" } });
    expect(momentsFor(next, plan("2027-01-05T02:00:00Z", "2027-01-06T10:30:00Z"), VN)).toEqual({ start: { date: "2027-01-10", time: "09:00" }, end: { date: "2027-01-12", time: "17:30" } });
    const midnight = plan("2027-01-04T17:00:00Z", "2027-01-07T17:00:00Z");
    expect(momentsFor(plannedSpan(midnight, VN)!, midnight, VN)).toEqual({ start: { date: "2027-01-05", time: "00:00" }, end: { date: "2027-01-08", time: "00:00" } });
  });
  it("giờ cũ làm kết thúc đứng trước bắt đầu thì lấy trọn ngày", () => {
    const night = plan("2027-01-05T13:00:00Z", "2027-01-06T01:00:00Z"); // 20:00 đến 08:00 hôm sau
    expect(momentsFor(span("2027-01-10", "2027-01-10"), night, VN)).toEqual({ start: { date: "2027-01-10", time: "00:00" }, end: { date: "2027-01-10", time: "23:59" } });
  });
  it("kéo cả thanh, kéo một đầu, và dừng ở một ngày hay 31 ngày", () => {
    const old = span("2027-01-30", "2027-02-02");
    expect(dragged(old, "move", -30)).toEqual(span("2026-12-31", "2027-01-03"));
    expect(dragged(old, "end", 3)).toEqual(span("2027-01-30", "2027-02-05"));
    expect(dragged(old, "end", -9)).toEqual(span("2027-01-30", "2027-01-30"));
    expect(dragged(old, "start", 2)).toEqual(span("2027-02-01", "2027-02-02"));
    expect(dragged(old, "start", 9)).toEqual(span("2027-02-02", "2027-02-02"));
    expect(lengthOf(dragged(old, "end", 90))).toBe(31);
    expect(lengthOf(dragged(old, "start", -90))).toBe(31);
  });
});

describe("trục thời gian", () => {
  it("trọn tuần, có hôm nay, có chỗ trống hai bên, và không bị một ngày xa kéo dài", () => {
    const window = windowOf([span("2027-01-20", "2027-07-01"), span("2090-01-01", "2090-01-02")], "2027-01-06", 1);
    expect(window.from).toBe("2026-12-28"); // thứ Hai
    expect(lengthOf(window) % 7).toBe(0);
    expect(window.to >= "2027-07-15").toBe(true);
    expect(window.to < "2027-08-01").toBe(true);
    expect(lengthOf(windowOf([], "2027-01-06", 0))).toBe(112);
    expect(lengthOf(windowOf([span("2000-01-01", "2099-12-31")], "2027-01-06", 1))).toBeLessThan(850);
  });
  it("cắt phần nằm ngoài", () => {
    const window = span("2027-01-04", "2027-01-31");
    expect(placeOf(span("2027-01-04", "2027-01-04"), window)).toEqual({ at: 0, days: 1 });
    expect(placeOf(span("2027-01-01", "2027-01-05"), window)).toEqual({ at: 0, days: 2 });
    expect(placeOf(span("2027-01-30", "2027-02-10"), window)).toEqual({ at: 26, days: 2 });
    expect(placeOf(span("2027-02-01", "2027-02-10"), window)).toBeNull();
  });
  it("chia tháng, qua cả năm và tháng Hai", () => {
    expect(monthsOf(span("2026-12-28", "2027-03-02"))).toEqual([span("2026-12-28", "2026-12-31"), span("2027-01-01", "2027-01-31"), span("2027-02-01", "2027-02-28"), span("2027-03-01", "2027-03-02")]);
  });
  it("những khoảng chồng nhau nằm khác hàng", () => {
    expect(lanesOf([{ from: 0, to: 10 }, { from: 5, to: 8 }, { from: 10, to: 12 }, { from: 7, to: 20 }])).toEqual([0, 1, 0, 2]);
    expect(lanesOf([{ from: 9, to: 10 }, { from: 0, to: 9 }])).toEqual([0, 0]);
  });
  it("đường phụ thuộc đi thẳng khi đủ chỗ, vòng qua khe giữa hai hàng khi không", () => {
    expect(linkPath({ x: 100, y: 22 }, { x: 150, y: 110 }, 44)).toBe("M100 22H107V110H150");
    expect(linkPath({ x: 100, y: 22 }, { x: 60, y: 110 }, 44)).toBe("M100 22H107V44H50V110H60");
    expect(linkPath({ x: 100, y: 110 }, { x: 60, y: 22 }, 44)).toBe("M100 110H107V88H50V22H60");
  });
  it("theo tuần: task có mặt ở mọi tuần nó chạm vào, tuần trống bị bỏ", () => {
    const long = { task: task("a"), span: span("2027-01-09", "2027-01-18") };
    const sprint = { id: "s", startOn: "2027-01-04", endOn: "2027-02-28" } as SprintDTO;
    const weeks = weeksOf([long], [sprint], [{ id: "m", title: "M", dueOn: "2027-02-07", doneAt: null, version: 1 }], 1);
    expect(weeks.map(({ from, to, tasks, sprints, milestones }) => [from, to, tasks.length, sprints.length, milestones.length])).toEqual([
      ["2027-01-04", "2027-01-10", 1, 1, 0], ["2027-01-11", "2027-01-17", 1, 1, 0], ["2027-01-18", "2027-01-24", 1, 1, 0], ["2027-02-01", "2027-02-07", 0, 1, 1],
    ]);
  });
});

describe("phụ thuộc", () => {
  const tasks = [task("a", { waitsFor: ["b", "x"] }), task("b", { waitsFor: ["c"], status: "in_progress" }), task("c"), task("x", { status: "done" })];
  it("chỉ cảnh báo khi đang làm mà việc phải chờ chưa xong", () => {
    expect(openWaits(tasks[0]!, tasks).map(({ id }) => id)).toEqual(["b"]);
    expect(tasks.map((one) => startedEarly(one, tasks))).toEqual([false, true, false, false]);
    expect(startedEarly({ ...tasks[1]!, status: "done" }, tasks)).toBe(false);
  });
  it("tìm chuỗi chờ và nói ra bằng lời", () => {
    expect(waitPath(tasks, "a", "c")!.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(waitPath(tasks, "c", "a")).toBeNull();
    expect(waitPath([task("a", { waitsFor: ["b"] }), task("b", { waitsFor: ["a"] })], "a", "z")).toBeNull();
    expect(loopText(tasks, "b", "a")).toContain("“A” đang chờ chính task này.");
    expect(loopText(tasks, "c", "a")).toContain("“A” đang chờ “B”, và việc đó lại chờ task này.");
    expect(loopText(tasks, "a", "c")).toContain("thùng rác");
  });
});
