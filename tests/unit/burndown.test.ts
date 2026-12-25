import { describe, expect, it } from "vitest";
import { type BurndownSpan, burndown, type ScopeRow } from "@/modules/hub-tasks/burndown";

const row = (date: string, change: ScopeRow["change"], taskId: string, points: number | null = null): ScopeRow => ({ date, change, taskId, points });
// Thứ Hai 4/1 đến thứ Sáu 8/1: 5 ngày.
const span: BurndownSpan = { startOn: "2027-01-04", endOn: "2027-01-08", createdOn: "2027-01-01", startedOn: "2027-01-04", lastOn: "2027-01-08" };
const START = [row("2027-01-02", "added", "A", 3), row("2027-01-02", "added", "B", 5), row("2027-01-03", "added", "C")];

/** Mỗi ngày: "tổng/còn, điểm tổng/còn, không điểm, +thêm -rút"; "·" là chưa có số. */
const actual = (rows: ScopeRow[], part: Partial<BurndownSpan> = {}) => burndown(rows, { ...span, ...part }).map(({ actual: day }) =>
  day ? `${day.total}/${day.remaining} ${day.points ? `${day.points.total}/${day.points.remaining}` : "-"} ${day.unpointed} +${day.added} -${day.removed}` : "·");
const ideal = (rows: ScopeRow[], part: Partial<BurndownSpan> = {}) => burndown(rows, { ...span, ...part }).map((day) => day.ideal && [day.ideal.tasks, day.ideal.points]);

describe("burndown", () => {
  // Làm tay. Lúc bắt đầu: A 3 điểm, B 5 điểm, C không điểm. T2 xong A; T3 thêm D 2 điểm; T4 rút B và xong C;
  // T5 D đổi thành 4 điểm; T6 mở lại A.
  const WEEK = [...START, row("2027-01-04", "done", "A", 3), row("2027-01-05", "added", "D", 2), row("2027-01-06", "removed", "B", 5),
    row("2027-01-06", "done", "C"), row("2027-01-07", "removed", "D", 2), row("2027-01-07", "added", "D", 4), row("2027-01-08", "reopened", "A", 3)];

  it("việc thêm vào, rút ra, đổi điểm và mở lại giữa chừng", () => {
    expect(actual(WEEK)).toEqual(["3/2 8/5 1 +0 -0", "4/3 10/7 1 +1 -0", "3/1 5/2 1 +0 -1", "3/1 7/4 1 +0 -0", "3/2 7/7 1 +0 -0"]);
  });

  it("đường lý tưởng đi từ số việc cuối ngày đầu (3 task, 8 điểm) về 0 ở ngày cuối, và không đổi khi thêm việc", () => {
    expect(ideal(WEEK)).toEqual([[2.4, 6.4], [1.8, 4.8], [1.2, 3.2], [0.6, 1.6], [0, 0]]);
  });

  it("ngày sau hôm nay không có số, nhưng vẫn có đường lý tưởng", () => {
    expect(actual(WEEK, { lastOn: "2027-01-05" })).toEqual(["3/2 8/5 1 +0 -0", "4/3 10/7 1 +1 -0", "·", "·", "·"]);
    expect(ideal(WEEK, { lastOn: "2027-01-05" })).toEqual(ideal(WEEK));
  });

  it("không task nào có điểm: điểm là null chứ không phải 0; điểm 0 do nhóm nhập thì là 0", () => {
    const rows = [row("2027-01-04", "added", "A"), row("2027-01-05", "removed", "A"), row("2027-01-05", "added", "A", 0)];
    expect(actual(rows, { lastOn: "2027-01-05" }).slice(0, 2)).toEqual(["1/1 - 1 +0 -0", "1/1 0/0 0 +0 -0"]);
    expect(ideal(rows)[0]).toEqual([0.8, null]);
  });

  it("Sprint không có việc: đếm được 0 task, không có điểm và không có đường lý tưởng", () => {
    expect(actual([])).toEqual(Array(5).fill("0/0 - 0 +0 -0"));
    expect(ideal([])).toEqual(Array(5).fill(null));
  });

  it("bắt đầu trễ: đường lý tưởng tính từ ngày bấm bắt đầu; trước khi Sprint được tạo thì không có số", () => {
    const rows = [row("2027-01-05", "added", "A"), row("2027-01-06", "added", "B"), row("2027-01-07", "added", "C")];
    const late = { createdOn: "2027-01-05", startedOn: "2027-01-06" };
    expect(actual(rows, late)).toEqual(["·", "1/1 - 1 +0 -0", "2/2 - 2 +0 -0", "3/3 - 3 +1 -0", "3/3 - 3 +0 -0"]);
    expect(ideal(rows, late)).toEqual([null, null, [1.33, null], [0.67, null], [0, null]]);
  });

  it("bắt đầu sớm: chưa tới ngày đầu thì chưa có số nào", () => {
    const early = { startedOn: "2027-01-03", lastOn: "2027-01-03" };
    expect([actual(START, early), ideal(START, early)]).toEqual([Array(5).fill("·"), Array(5).fill(null)]);
  });

  it("làm trễ: vẽ tiếp tới ngày kết thúc thật, đường lý tưởng nằm ở 0", () => {
    const rows = [...START, row("2027-01-05", "done", "A", 3), row("2027-01-10", "done", "B", 5), row("2027-01-11", "done", "C")];
    const late = { lastOn: "2027-01-11" };
    expect(actual(rows, late).slice(4)).toEqual(["3/2 8/5 1 +0 -0", "3/2 8/5 1 +0 -0", "3/1 8/0 1 +0 -0", "3/0 8/0 1 +0 -0"]);
    expect(ideal(rows, late)).toEqual([...ideal(rows), [0, 0], [0, 0], [0, 0]]);
  });

  it("mở lại sau ngày cuối: việc đưa về lại được tính, không báo là đã xong hết", () => {
    const rows = [...START, row("2027-01-05", "done", "A", 3), row("2027-01-08", "removed", "B", 5), row("2027-01-08", "removed", "C"),
      row("2027-01-10", "added", "B", 5), row("2027-01-10", "added", "C")];
    expect(actual(rows, { lastOn: "2027-01-10" }).slice(4)).toEqual(["1/0 3/0 0 +0 -2", "1/0 3/0 0 +0 -0", "3/2 8/5 1 +2 -0"]);
  });

  it("Sprint bị bỏ quên nhiều năm không kéo biểu đồ dài vô hạn", () => {
    expect(burndown(START, { ...span, lastOn: "2035-01-01" })).toHaveLength(5 + 366);
  });

  it("Sprint một ngày; thêm rồi rút trong một ngày thì không phải ngày thêm việc", () => {
    expect(ideal(START, { endOn: "2027-01-04", lastOn: "2027-01-04" })).toEqual([[0, 0]]);
    expect(actual([...START, row("2027-01-05", "added", "D"), row("2027-01-05", "removed", "D")])[1]).toBe("3/3 8/8 1 +0 -0");
  });
});
