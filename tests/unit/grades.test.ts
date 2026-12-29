import { describe, expect, test } from "vitest";
import { DEFAULT_BANDS, gradeOf, predict, soFar } from "@/modules/grades/domain";

const parts = (...rows: [weight: number, score?: number | null][]) => rows.map(([weight, score = null]) => ({ weight, score }));
const open = (a: unknown, bPlus: unknown, b: unknown) => ({
  state: "open", needs: [{ band: "A", need: a }, { band: "B+", need: bPlus }, { band: "B", need: b }],
});
const need = (rows: ReturnType<typeof parts>, min: number) => {
  const result = predict(rows, [{ label: "x", min }]);
  return result.state === "open" ? result.needs[0].need : result.state;
};

describe("predict", () => {
  test("ví dụ của spec, 10/40/50", () => {
    expect(predict(parts([10], [40], [50]), DEFAULT_BANDS)).toEqual(open(8.5, 8, 7));
    expect(predict(parts([10, 9], [40], [50]), DEFAULT_BANDS)).toEqual(open(8.5, 7.9, 6.8));
    expect(predict(parts([10, 9], [40, 7], [50]), DEFAULT_BANDS)).toEqual(open(9.6, 8.6, 6.6));
  });

  test("tổng phần trăm phải đúng 100, không lệch vì số thực", () => {
    const incomplete = (missing: number) => ({ state: "incomplete", missing });
    expect(predict([], DEFAULT_BANDS)).toEqual(incomplete(100));
    expect(predict(parts([10, 9], [40, 7]), DEFAULT_BANDS)).toEqual(incomplete(50));
    expect(predict(parts([33.3], [33.3], [33.3]), DEFAULT_BANDS)).toEqual(incomplete(0.1));
    expect(predict(parts([33.33], [33.33], [33.33]), DEFAULT_BANDS)).toEqual(incomplete(0.01));
    expect(predict(parts(...Array(7).fill([14.3])), DEFAULT_BANDS)).toEqual(incomplete(-0.1)); // thừa
    expect(predict(parts([33.33, 8.5], [33.33, 8.5], [33.34]), DEFAULT_BANDS)).toEqual(open(8.5, 7.1, 4.1)); // 8,5 đúng, không thành 8,6
    expect(predict(parts(...Array(6).fill([14.29, 7]), [14.26, 7]), DEFAULT_BANDS)).toEqual({ state: "final", score: 7, band: "B" });
  });

  test("làm tròn lên 0,1, nhưng số vừa đúng thì giữ nguyên", () => {
    // Mọi mốc 0,1 với mọi trọng số nguyên: phần đã có đúng bằng mốc thì phần còn lại cần đúng mốc đó.
    for (let min = 1; min <= 100; min++) {
      for (let weight = 1; weight < 100; weight++) expect(need(parts([weight, min / 10], [100 - weight]), min / 10)).toBe(min / 10);
    }
    expect(need(parts([99.99, 5], [0.01]), 5)).toBe(5);
    expect(need(parts([50, 8.49], [50]), 8.5)).toBe(8.6); // cần 8,51
  });

  test("đạt đúng số được báo thì chắc chắn đủ mốc, ít hơn 0,1 thì không đủ", () => {
    for (const [weight, score] of [[10, 9], [33.33, 7.77], [66.67, 7.95], [14.29, 9.99]]) {
      for (const { label, min } of DEFAULT_BANDS) {
        const answer = need(parts([weight, score], [100 - weight]), min) as number;
        const marks = (last: number) => predict(parts([weight, score], [100 - weight, last]), [{ label, min }]);
        expect(marks(answer)).toMatchObject({ band: label });
        expect(marks(Math.round(answer * 10 - 1) / 10)).toMatchObject({ band: null });
      }
    }
  });

  test("trên 10 là không còn đạt được, từ 0 trở xuống là đã chắc chắn", () => {
    expect(need(parts([50, 7], [50]), 8.5)).toBe(10);
    expect(need(parts([50, 6.99], [50]), 8.5)).toBe("impossible"); // 10,01
    expect(need(parts([50, 7.05], [50]), 8.5)).toBe(10); // 9,95
    expect(need(parts([70, 10], [30]), 7)).toBe("reached");
    expect(need(parts([70, 9.99], [30]), 7)).toBe(0.1);
    expect(need(parts([50], [50]), 0)).toBe("reached");
  });

  test("điểm 0 là điểm, chưa có điểm thì không phải 0", () => {
    expect(predict(parts([50, 0], [50, 10]), DEFAULT_BANDS)).toEqual({ state: "final", score: 5, band: null });
    expect(predict(parts([50], [50, 10]), DEFAULT_BANDS)).toEqual(open(7, 6, 4));
  });

  test("đủ điểm: 8 (40%) và 9 (60%) cho 8,6; điểm cắt xuống nên không cao hơn mức chữ", () => {
    expect(predict(parts([40, 8], [60, 9]), DEFAULT_BANDS)).toEqual({ state: "final", score: 8.6, band: "A" });
    expect(predict(parts([99.99, 8.5], [0.01, 8.49]), DEFAULT_BANDS)).toEqual({ state: "final", score: 8.49, band: "B+" });
  });

  test("mức xếp từ cao xuống dù gửi lộn xộn", () => {
    const bands = [{ label: "D", min: 4 }, { label: "A", min: 9 }];
    expect(predict(parts([100]), bands)).toEqual({ state: "open", needs: [{ band: "A", need: 9 }, { band: "D", need: 4 }] });
    expect(predict(parts([100, 9.5]), bands)).toMatchObject({ band: "A" });
  });
});

test("gradeOf: điểm nhập thẳng", () => {
  expect(gradeOf(8.5, DEFAULT_BANDS)).toEqual({ state: "final", score: 8.5, band: "A" });
  expect(gradeOf(8.49, DEFAULT_BANDS)).toEqual({ state: "final", score: 8.49, band: "B+" });
  expect(gradeOf(0, DEFAULT_BANDS)).toEqual({ state: "final", score: 0, band: null });
});

test("the score so far counts only what has been graded, and says how much that is", () => {
  const part = (weight: number, score: number | null) => ({ weight, score });
  expect(soFar([])).toBeNull();
  expect(soFar([part(40, null), part(60, null)])).toBeNull();
  expect(soFar([part(10, 9), part(40, 7), part(50, null)])).toEqual({ score: 7.4, graded: 50 });
  expect(soFar([part(40, 8), part(60, 7)])).toEqual({ score: 7.4, graded: 100 });
  expect(soFar([part(60, 8)])).toEqual({ score: 8, graded: 60 });
  expect(soFar([part(1, 7), part(2, 8)])).toEqual({ score: 7.66, graded: 3 });
  expect(soFar([part(50, 0), part(50, null)])).toEqual({ score: 0, graded: 50 });
});
