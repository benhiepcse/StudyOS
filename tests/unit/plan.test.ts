import { expect, test } from "vitest";
import type { BlockDTO } from "@/modules/calendar/domain";
import { blockProblems, blockTimes, overnight, readBlock } from "@/modules/calendar/form";
import { planDays, shifted, showMinutes, weekDates } from "@/modules/calendar/plan";

const VN = "Asia/Ho_Chi_Minh", NY = "America/New_York";
const block = (startAt: string, endAt: string, more: Partial<BlockDTO> = {}): BlockDTO =>
  ({ id: startAt, taskId: "t", hubTaskId: null, hub: null, taskTitle: "Ôn tập", startAt, endAt, locked: false, displaced: false, conflict: null, studyPlanId: null, studyKind: null, version: 1, ...more });
const night = block("2026-12-22T16:00:00.000Z", "2026-12-22T18:00:00.000Z"); // 23:00 đến 01:00 ở Việt Nam
const seen = (blocks: BlockDTO[], dates: string[], zone = VN) =>
  planDays(blocks, dates, zone).map(({ pieces, minutes }) => [pieces.map((p) => [p.minutes, p.before, p.after]), minutes]);

test("phiên qua nửa đêm có ở cả hai ngày, tổng chỉ đếm một lần", () => {
  expect(seen([night], ["2026-12-21", "2026-12-22", "2026-12-23"])).toEqual([[[], 0], [[[60, false, true]], 60], [[[60, true, false]], 60]]);
});

test("phiên kết thúc đúng nửa đêm chỉ có ở một ngày", () => {
  expect(seen([block("2026-12-22T16:00:00Z", "2026-12-22T17:00:00Z")], ["2026-12-22", "2026-12-23"])).toEqual([[[[60, false, false]], 60], [[], 0]]);
});

test("phiên chưa có chỗ vẫn hiện nhưng không vào tổng", () => {
  expect(seen([{ ...night, displaced: true }], ["2026-12-22"])).toEqual([[[[60, false, true]], 0]]);
});

test("ngày đổi giờ mùa đếm phút thật", () => {
  // 00:00 đến 06:00 ngày 8/3 ở New York chỉ dài 5 giờ.
  expect(seen([block("2026-03-08T05:00:00Z", "2026-03-08T10:00:00Z")], ["2026-03-08"], NY)[0]![1]).toBe(300);
});

test("tuần theo ngày đầu tuần trong hồ sơ", () => {
  expect(weekDates("2026-12-27", 1)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  expect(weekDates("2026-12-27", 0)[0]).toBe("2026-12-27");
});

test("kéo sang ngày khác giữ giờ trên đồng hồ, cả qua nửa đêm và qua ngày đổi giờ", () => {
  expect(shifted(night, 1, VN)).toEqual({
    send: { start: { date: "2026-12-23", time: "23:00" }, end: { date: "2026-12-24", time: "01:00" } },
    shown: { startAt: "2026-12-23T16:00:00Z", endAt: "2026-12-23T18:00:00Z" },
  });
  expect(shifted(block("2026-03-07T14:00:00Z", "2026-03-07T15:00:00Z"), 1, NY).shown).toEqual({ startAt: "2026-03-08T13:00:00Z", endAt: "2026-03-08T14:00:00Z" });
});

test("form: kết thúc sớm hơn bắt đầu là ngày hôm sau, 00:00 cũng vậy", () => {
  const values = readBlock(night, VN);
  expect(values).toMatchObject({ date: "2026-12-22", start: "23:00", end: "01:00" });
  expect(blockTimes(values)).toEqual({ start: { date: "2026-12-22", time: "23:00" }, end: { date: "2026-12-23", time: "01:00" } });
  expect(blockTimes({ ...values, end: "00:00" }).end).toEqual({ date: "2026-12-23", time: "00:00" });
  expect(overnight({ ...values, start: "00:30" })).toBe(false);
  expect(overnight({ ...values, end: "0" })).toBe(false);
});

test("form: nói rõ ô nào thiếu hoặc sai", () => {
  const empty = readBlock(null, VN);
  expect(blockProblems(empty)).toEqual({ taskId: "Chọn task.", date: "Chọn ngày.", start: "Chọn giờ bắt đầu.", end: "Chọn giờ kết thúc." });
  const values = readBlock(null, VN, { taskId: "t", date: "2026-12-22", start: "09:00", end: "09:00" });
  expect(blockProblems(values)).toMatchObject({ start: undefined, end: "Giờ kết thúc phải khác giờ bắt đầu." });
  expect(blockProblems({ ...values, end: "10:00" })).toEqual({ taskId: undefined, date: undefined, start: undefined, end: undefined });
});

test("thời lượng", () => {
  expect([0, 45, 60, 90, 750].map(showMinutes)).toEqual(["0 phút", "45 phút", "1 giờ", "1 giờ 30", "12 giờ 30"]);
});
