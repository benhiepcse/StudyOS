import { describe, expect, it } from "vitest";
import { ADVISED, capOf, loadOf, shareWeek, weekOf } from "@/modules/scheduling/advice";
import { DEFAULT_LIMITS } from "@/modules/scheduling/schema";
import { firstDate, nextDate, type RepeatRule } from "@/modules/tasks/repeat";
import { roomyDate } from "@/modules/tasks/room";
import { addDays } from "@/shared/time/local";

const MON = "2026-12-28", EIGHT = { dailyCapMin: 480, weekendCapMin: 480 }, daily: RepeatRule = { kind: "daily" };

/** Người học làm đúng mọi buổi, theo cách server đặt lần sau: xong buổi này thì buổi kế tiếp mới có ngày. */
function live(subjects: { minutes: number; rule?: RepeatRule }[], caps: typeof EIGHT, days: number) {
  const used = new Map<string, number>(), done = subjects.map(() => 0), plan = new Map<string, number[]>();
  const put = (i: number, from: string) => {
    const { minutes, rule = daily } = subjects[i]!, date = roomyDate({ from, minutes, until: rule.until }, used, caps);
    if (!date) return;
    used.set(date, (used.get(date) ?? 0) + minutes);
    plan.set(date, [...(plan.get(date) ?? []), i]);
  };
  subjects.forEach(({ rule = daily }, i) => put(i, firstDate(rule, MON)));
  for (let n = 0, date = MON; n < days; n++, date = addDays(date, 1)) for (const i of plan.get(date) ?? []) { done[i]!++; put(i, nextDate(subjects[i]!.rule ?? daily, date, date)); }
  return { used, done, plan };
}

describe("giới hạn mỗi ngày", () => {
  it("4 môn 2 giờ là đủ 8 giờ; môn thứ năm dù 1 phút cũng sang ngày khác", () => {
    const used = new Map([[MON, 360]]);
    expect(roomyDate({ from: MON, minutes: 120 }, used, EIGHT)).toBe(MON);
    used.set(MON, 480);
    expect(roomyDate({ from: MON, minutes: 1 }, used, EIGHT)).toBe("2026-12-29");
  });
  it("mặc định: ngày thường 8 giờ, cuối tuần 10 giờ, quá 1 phút là sang ngày khác", () => {
    const friday = "2027-01-01", used = new Map([[friday, 480], ["2027-01-02", 599], ["2027-01-03", 600]]);
    expect(roomyDate({ from: friday, minutes: 1 }, used, DEFAULT_LIMITS)).toBe("2027-01-02");
    expect(roomyDate({ from: friday, minutes: 2 }, used, DEFAULT_LIMITS)).toBe("2027-01-04");
  });
  it("cuối tuần có giới hạn riêng, thiếu thì như ngày thường", () => {
    expect(["2027-01-01", "2027-01-02", "2027-01-03"].map((date) => capOf({ dailyCapMin: 240, weekendCapMin: 300 }, date))).toEqual([240, 300, 300]);
    expect(capOf({ dailyCapMin: 240 }, "2027-01-02")).toBe(240);
    expect(roomyDate({ from: "2027-01-01", minutes: 290 }, new Map(), { dailyCapMin: 240, weekendCapMin: 300 })).toBe("2027-01-02");
  });
  it("không xếp sau ngày kết thúc, và không xếp buổi dài hơn mọi ngày", () => {
    expect(roomyDate({ from: MON, until: MON, minutes: 1 }, new Map([[MON, 480]]), EIGHT)).toBeNull();
    expect(roomyDate({ from: MON, minutes: 481 }, new Map(), EIGHT)).toBeNull();
  });
  it("5 môn mỗi ngày 2 giờ: xoay vòng, môn nào cũng học 4 trên 5 ngày, không ngày nào quá 8 giờ", () => {
    const { used, done, plan } = live(Array.from({ length: 5 }, () => ({ minutes: 120 })), EIGHT, 50);
    expect(Math.max(...used.values())).toBe(480);
    expect(done).toEqual([40, 40, 40, 40, 40]);
    expect(plan.get(MON)).toEqual([0, 1, 2, 3]);
  });
  it("các môn dài ngắn bất kỳ: không ngày nào quá giới hạn, không môn nào bị bỏ quên", () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 200; round++) {
      const caps = { dailyCapMin: 120 + random(8) * 30, weekendCapMin: 120 + random(10) * 30 };
      const subjects = Array.from({ length: 1 + random(8) }, () => ({ minutes: 1 + random(120) }));
      const { used, done } = live(subjects, caps, 60);
      for (const [date, minutes] of used) expect(minutes).toBeLessThanOrEqual(capOf(caps, date));
      expect(Math.min(...done)).toBeGreaterThan(5);
    }
  });
});

describe("lượng học nên có", () => {
  it("mức đề xuất là 30 giờ mỗi tuần và không bị cảnh báo", () => {
    expect(weekOf(ADVISED)).toBe(1800);
    expect(loadOf(ADVISED)).toBe("fine");
    expect(loadOf({ dailyCapMin: 360, weekendCapMin: 240 })).toBe("slower");
    expect(loadOf(EIGHT)).toBe("risky");
  });
  it("chia giờ cần học theo 4 : 5, chạm trần thì bên kia nhận", () => {
    expect(shareWeek(1800, EIGHT)).toEqual({ weekdayMin: 240, weekendMin: 300, missingMin: 0 });
    expect(shareWeek(2400, { dailyCapMin: 240, weekendCapMin: 600 })).toEqual({ weekdayMin: 240, weekendMin: 600, missingMin: 0 });
    expect(shareWeek(1800, { dailyCapMin: 480, weekendCapMin: 150 })).toEqual({ weekdayMin: 300, weekendMin: 150, missingMin: 0 });
    expect(shareWeek(4000, EIGHT)).toEqual({ weekdayMin: 480, weekendMin: 480, missingMin: 640 });
    for (let need = 0; need <= 3360; need += 35) {
      const { weekdayMin, weekendMin } = shareWeek(need, EIGHT);
      expect(5 * weekdayMin + 2 * weekendMin).toBeGreaterThanOrEqual(need);
    }
  });
});
