import { describe, expect, it } from "vitest";
import type { BurndownDayDTO, SprintDTO } from "@/modules/hub-tasks/domain";
import { burndownGap, dayLabels, linePath, measuredSprints, seriesOf, ticksFor, xOf } from "@/modules/hub-tasks/chart";
import { addDays } from "@/shared/time/local";

const day = (remaining: number | null, total = 5): BurndownDayDTO => ({
  date: "2027-01-04", ideal: { tasks: 2.5, points: null },
  actual: remaining === null ? null : { total, remaining, points: null, unpointed: total, added: 0, removed: 0 },
});
const sprint = (id: string, more: Partial<SprintDTO> = {}) => ({ id, state: "active", startOn: "2027-01-04", endOn: "2027-01-17", ...more }) as SprintDTO;

describe("trục", () => {
  it("vạch là số nguyên tròn, tối đa 5 khoảng, phủ hết", () => {
    expect(ticksFor(0)).toEqual([0, 1]);
    expect(ticksFor(3)).toEqual([0, 1, 2, 3]);
    expect(ticksFor(7)).toEqual([0, 2, 4, 6, 8]);
    expect(ticksFor(23)).toEqual([0, 5, 10, 15, 20, 25]);
    expect(ticksFor(400)).toEqual([0, 100, 200, 300, 400]);
    for (let max = 1; max < 3000; max += 7) {
      const ticks = ticksFor(max);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
  it("một ngày thì đứng giữa", () => {
    expect(xOf(0, 1)).toBe(50);
    expect(xOf(3, 4)).toBe(100);
  });
  it("nhãn ngày: đầu, ngày cuối của Sprint, và không chen nhau", () => {
    const dates = Array.from({ length: 20 }, (_, i) => addDays("2027-01-04", i));
    const labels = dayLabels(dates, "2027-01-17");
    expect(labels).toEqual(expect.arrayContaining([0, 13]));
    expect(labels.every((index, i) => i === 0 || index - labels[i - 1]! >= 4)).toBe(true);
    expect(dayLabels(["2027-01-04"], "2027-01-04")).toEqual([0]);
    expect(dayLabels(dates.slice(0, 3), "2027-01-06")).toEqual([0, 1, 2]);
  });
});

describe("đường", () => {
  it("null là chỗ trống, số đứng một mình là một chấm", () => {
    expect(linePath([4, 2, 0], 4)).toBe("M0 0L50 50L100 100");
    expect(linePath([null, 2, null], 4)).toBe("M50 50h0");
    expect(linePath([4, null, 2, 2, null], 4)).toBe("M0 0h0M50 50L75 50");
    expect(linePath([null], 4)).toBe("");
  });
  it("điểm vắng thì là chỗ trống", () => {
    expect(seriesOf([day(3), day(null)], "tasks")).toEqual({ left: [3, null], ideal: [2.5, 2.5] });
    expect(seriesOf([day(3)], "points")).toEqual({ left: [null], ideal: [null] });
  });
});

describe("chưa đủ dữ liệu", () => {
  it("nói đúng lý do", () => {
    expect(burndownGap(sprint("a"), null, "2027-01-05")).toContain("chưa bắt đầu");
    expect(burndownGap(sprint("a"), [day(null)], "2027-01-02")).toBe("Chưa tới ngày đầu của Sprint.");
    expect(burndownGap(sprint("a"), [day(0, 0), day(null)], "2027-01-05")).toContain("chưa có task nào");
    expect(burndownGap(sprint("a"), [day(0), day(null)], "2027-01-05")).toBeNull();
    expect(burndownGap(sprint("a"), [{ ...day(null), ideal: null }, day(3)], "2027-01-05")).toContain("một ngày"); // bắt đầu đúng ngày cuối
  });
  it("Sprint đang chạy trước, rồi Sprint kết thúc sau cùng", () => {
    const old = sprint("old", { state: "completed", completedAt: "2027-01-01T00:00:00Z" }), late = sprint("late", { state: "completed", completedAt: "2027-02-01T00:00:00Z" });
    expect(measuredSprints([old, late, sprint("next", { state: "upcoming" }), sprint("now")]).map(({ id }) => id)).toEqual(["now", "late", "old"]);
  });
});
