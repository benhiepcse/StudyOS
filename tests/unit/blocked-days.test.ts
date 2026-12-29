import { describe, expect, it } from "vitest";
import { busyAt, busyOnDue } from "@/modules/hub-tasks/busy";
import type { HubTaskDTO } from "@/modules/hub-tasks/domain";
import { busySpans, datesOf, rearranged } from "@/modules/scheduling/form";
import type { ExceptionDTO } from "@/modules/scheduling/dto";
import { roomyDate } from "@/modules/tasks/room";
import { addDays } from "@/shared/time/local";

const ZONE = "Asia/Ho_Chi_Minh", CAPS = { dailyCapMin: 480 };
const whole = (id: string, date: string, kind: ExceptionDTO["kind"] = "busy"): ExceptionDTO =>
  ({ id, kind, startAt: new Date(`${date}T00:00:00+07:00`).toISOString(), endAt: new Date(`${addDays(date, 1)}T00:00:00+07:00`).toISOString() });

describe("ngày đã chặn", () => {
  it("việc lặp lại bỏ qua ngày chặn, và dừng ở ngày kết thúc", () => {
    const blocked = new Set(["2027-01-04", "2027-01-05"]), at = { from: "2027-01-04", minutes: 0 };
    expect(roomyDate(at, new Map(), CAPS, blocked)).toBe("2027-01-06");
    expect(roomyDate({ ...at, until: "2027-01-05" }, new Map(), CAPS, blocked)).toBeNull();
    expect(roomyDate({ ...at, minutes: 60 }, new Map([["2027-01-06", 450]]), CAPS, blocked)).toBe("2027-01-07");
  });
  it("các ngày liền nhau cùng loại thành một khoảng; giờ lẻ và rảnh thêm không phải ngày chặn", () => {
    const list = [whole("1", "2027-01-04"), whole("2", "2027-01-05"), whole("3", "2027-01-05", "break"), whole("4", "2027-01-08"), whole("5", "2027-01-09", "available"),
      { ...whole("6", "2027-01-10"), endAt: "2027-01-10T03:00:00.000Z" }];
    const spans = busySpans(list, ZONE, "2027-01-05", "2027-01-31");
    expect(spans).toEqual([
      { kind: "busy", from: "2027-01-04", to: "2027-01-05", ids: ["1", "2"] }, { kind: "break", from: "2027-01-05", to: "2027-01-05", ids: ["3"] },
      { kind: "busy", from: "2027-01-08", to: "2027-01-08", ids: ["4"] }]);
    expect([...datesOf(spans)].sort()).toEqual(["2027-01-04", "2027-01-05", "2027-01-08"]);
    expect(busySpans(list, ZONE, "2027-01-11", "2027-01-17")).toEqual([]);
  });
  it("khoảng xếp lại tới một tuần sau phiên cuối, không quá 31 ngày", () => {
    expect(rearranged(["2027-01-05", "2027-01-04"])).toEqual({ from: "2027-01-04", to: "2027-01-12" });
    expect(rearranged(["2027-01-01", "2027-01-31"])).toEqual({ from: "2027-01-01", to: "2027-01-31" });
  });
});

describe("hạn rơi vào ngày người làm bận", () => {
  const { startAt, endAt } = whole("", "2027-01-05"), busy = [{ userId: "b", startAt, endAt }];
  it("tính cả 00:00 và 23:59 của ngày đó, theo múi giờ người xem", () => {
    const at = (date: string, time = "", zone = ZONE) => busyAt(busy, ["a", "b"], { date, time }, zone);
    expect([at("2027-01-05"), at("2027-01-05", "00:00"), at("2027-01-04"), at("2027-01-06", "00:00"), at("")]).toEqual([["b"], ["b"], [], [], []]);
    // Tokyo sớm hơn hai giờ: ngày bận ở Việt Nam là 02:00 ngày 05 tới 02:00 ngày 06.
    expect([at("2027-01-05", "01:00", "Asia/Tokyo"), at("2027-01-06", "01:00", "Asia/Tokyo")]).toEqual([[], ["b"]]);
  });
  it("người đã xong phần mình, task đã xong hay chưa có hạn thì không cảnh báo", () => {
    const task = (more: object) => ({ status: "todo", dueAt: "2027-01-05T10:00:00.000Z", assignees: [{ userId: "b", isPrimary: true, done: false }], ...more }) as HubTaskDTO;
    expect(busyOnDue(task({}), busy, ZONE)).toEqual(["b"]);
    for (const more of [{ status: "done" }, { dueAt: null }, { assignees: [{ userId: "b", isPrimary: true, done: true }] }]) expect(busyOnDue(task(more), busy, ZONE)).toEqual([]);
  });
});
