import { describe, expect, it } from "vitest";
import type { AvailabilityDTO } from "@/modules/scheduling/dto";
import { copyDay, crosses, dayText, exceptionWhen, firstBadDay, hoursProblems, minuteOptions, readHours, rulesOf, weekOrder } from "@/modules/scheduling/form";
import { sameBut } from "@/modules/identity/profileVersion";

const limits = { dailyCapMin: 240, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 };
const saved: AvailabilityDTO = { usesDefault: false, limits, exceptions: [], version: 3, rules: [
  { weekday: 1, localStart: "08:00", localEnd: "11:30", kind: "available" }, { weekday: 1, localStart: "22:00", localEnd: "24:00", kind: "available" },
  { weekday: 1, localStart: "09:00", localEnd: "09:15", kind: "break" },
] };

describe("form giờ học", () => {
  it("đọc rồi ghi lại đúng như cũ, hết ngày hiện là 00:00", () => {
    const { days } = readHours(saved);
    expect(days[1]![1]).toEqual({ kind: "available", start: "22:00", end: "00:00" });
    expect(rulesOf(days)).toEqual(saved.rules);
    expect(dayText(days[1]!)).toEqual({ free: "08:00–11:30, 22:00–00:00", rest: "09:00–09:15" });
    expect(dayText([])).toEqual({ free: "Không có giờ rảnh", rest: "" });
  });
  it("chép một ngày sang ngày khác mà không dùng chung", () => {
    const { days } = readHours(saved), next = copyDay(days, 1, [2, 3]);
    expect(next[2]).toEqual(days[1]);
    expect(next[2]![0]).not.toBe(days[1]![0]);
    expect(next[4]).toEqual([]);
  });
  it("chỉ ra ô sai và ngày của nó", () => {
    const values = readHours(saved);
    expect(Object.values(hoursProblems(values)).filter(Boolean)).toEqual([]);
    values.days[4] = [{ kind: "available", start: "", end: "25:00" }];
    const problems = hoursProblems(values);
    expect(problems["days.4.0.start"]).toBe("Nhập giờ bắt đầu.");
    expect(problems["days.4.0.end"]).toBeTruthy();
    expect(firstBadDay(problems)).toBe(4);
    expect(hoursProblems({ days: Array.from({ length: 7 }, () => []), limits }).days).toBe("Thêm ít nhất một khoảng rảnh trong tuần.");
    expect(hoursProblems({ ...values, limits: { ...limits, maxSessionMin: 20 } })["limits.maxSessionMin"]).toBeTruthy();
  });
  it("biết khoảng nào kéo sang hôm sau", () => {
    expect(crosses({ start: "22:00", end: "01:00" })).toBe(true);
    expect(crosses({ start: "22:00", end: "00:00" })).toBe(false);
    expect(crosses({ start: "08:00", end: "" })).toBe(false);
  });
  it("số đang lưu luôn có trong danh sách", () => {
    expect(minuteOptions([30, 60], 45).map(({ value }) => value)).toEqual(["30", "45", "60"]);
    expect(minuteOptions([0], 0)).toEqual([{ value: "0", label: "Không nghỉ" }]);
  });
  it("ngày khác thường: cả ngày, hoặc theo giờ", () => {
    const one = (startAt: string, endAt: string) => exceptionWhen({ id: "1", kind: "busy", startAt, endAt }, "Asia/Ho_Chi_Minh");
    expect(one("2026-12-27T17:00:00Z", "2026-12-28T17:00:00Z")).toEqual({ date: "2026-12-28", time: "cả ngày" });
    expect(one("2026-12-28T15:00:00Z", "2026-12-28T18:00:00Z")).toEqual({ date: "2026-12-28", time: "22:00–01:00 hôm sau" });
  });
  it("tuần bắt đầu theo hồ sơ", () => {
    expect(weekOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(weekOrder(0)[0]).toBe(0);
  });
  it("chỉ khác số phiên bản thì coi như chưa ai sửa", () => {
    expect(sameBut({ version: 1, a: 1 } as never, { version: 2, a: 1 } as never)).toBe(true);
    expect(sameBut({ version: 1, a: 1 } as never, { version: 2, a: 2 } as never)).toBe(false);
  });
});
