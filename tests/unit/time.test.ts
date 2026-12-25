import { describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
import { blockConflict } from "@/modules/calendar/domain";
import { dayRange, minutesWithin, weekRange } from "@/shared/time/range";
import { instantAt } from "@/shared/time/zone";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const day = (date: string) => Temporal.PlainDate.from(date);
const text = ({ from, to }: { from: Temporal.Instant; to: Temporal.Instant }) => [String(from), String(to)];
const hours = ({ from, to }: { from: Temporal.Instant; to: Temporal.Instant }) => from.until(to).total("hours");

describe("ngày và tuần theo múi giờ hồ sơ", () => {
  it("ngày bắt đầu lúc nửa đêm địa phương", () => {
    expect(text(dayRange(day("2026-12-23"), VN))).toEqual(["2026-12-22T17:00:00Z", "2026-12-23T17:00:00Z"]);
  });

  it("ngày đổi giờ mùa dài 23 hoặc 25 giờ", () => {
    expect(hours(dayRange(day("2026-03-08"), NY))).toBe(23);
    expect(hours(dayRange(day("2026-11-01"), NY))).toBe(25);
    // Havana lùi giờ từ 01:00 về 00:00: ngày bắt đầu ở lần 00:00 đầu tiên.
    expect(hours(dayRange(day("2026-11-01"), "America/Havana"))).toBe(25);
  });

  it("tuần bắt đầu thứ Hai, Chủ nhật hoặc ngày khác; luôn chứa ngày đã cho", () => {
    const starts = (date: string, weekStart: number) => String(weekRange(day(date), "UTC", weekStart).from).slice(0, 10);
    expect(text(weekRange(day("2026-12-23"), VN, 1))).toEqual(["2026-12-20T17:00:00Z", "2026-12-27T17:00:00Z"]);
    expect(starts("2026-12-27", 1)).toBe("2026-12-21"); // Chủ nhật là cuối tuần
    expect(starts("2026-12-21", 1)).toBe("2026-12-21");
    expect(starts("2026-12-27", 0)).toBe("2026-12-27");
    expect(starts("2026-12-26", 0)).toBe("2026-12-20");
    expect(starts("2026-12-25", 6)).toBe("2026-12-19");
  });

  it("tuần đổi giờ mùa vẫn đủ bảy ngày địa phương", () => {
    expect(hours(weekRange(day("2026-03-08"), NY, 1))).toBe(167);
  });
});

describe("số phút trong khoảng", () => {
  it("khối 23:00–01:00 cho 60 phút ở mỗi ngày", () => {
    const block = { startAt: "2026-12-23T16:00:00.000Z", endAt: "2026-12-23T18:00:00.000Z" };
    const on = (date: string) => minutesWithin(block, dayRange(day(date), VN));
    expect([on("2026-12-22"), on("2026-12-23"), on("2026-12-24"), on("2026-12-25")]).toEqual([0, 60, 60, 0]);
    expect(minutesWithin(block, weekRange(day("2026-12-23"), VN, 1))).toBe(120);
  });

  it("khối chỉ chạm ranh giới thì là 0", () => {
    const block = { startAt: "2026-12-23T15:00:00Z", endAt: "2026-12-23T17:00:00Z" };
    expect(minutesWithin(block, dayRange(day("2026-12-24"), VN))).toBe(0);
  });
});

it("giờ địa phương thành thời điểm, kể cả giờ bị bỏ qua và giờ lặp lại", () => {
  const at = (date: string, time: string, zone: string) => instantAt({ date, time }, zone).toISOString();
  expect(at("2026-12-25", "14:30", VN)).toBe("2026-12-25T07:30:00.000Z");
  expect(at("2026-03-08", "02:30", NY)).toBe("2026-03-08T07:30:00.000Z");
  expect(at("2026-11-01", "01:30", NY)).toBe("2026-11-01T06:30:00.000Z");
});

it("00:00 là lúc bắt đầu ngày, đúng như dayRange, kể cả khi nửa đêm lặp lại", () => {
  for (const [date, zone] of [["2026-11-01", "America/Havana"], ["2026-03-08", "America/Havana"], ["2026-12-25", VN]]) {
    expect(instantAt({ date, time: "00:00" }, zone).getTime()).toBe(dayRange(day(date), zone).from.epochMilliseconds);
  }
});

it("server báo lỗi ngay khi khởi động nếu Node không có Temporal", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  await register();
  vi.stubGlobal("Temporal", undefined);
  try {
    await expect(register()).rejects.toThrow("Node 26");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it("DEADLINE_MOVED khi phiên kết thúc sau hạn; phút của hạn vẫn còn trong hạn", () => {
  const ending = (endAt: string, dueAt: string | null) => blockConflict({ startAt: endAt, endAt, displaced: false }, dueAt, []);
  const due = "2026-12-25T16:59:00.000Z"; // 23:59, hạn mặc định của một ngày
  expect(ending("2026-12-25T16:00:00.000Z", due)).toBeNull();
  expect(ending("2026-12-25T17:00:00.000Z", due)).toBeNull(); // phiên đến nửa đêm
  expect(ending("2026-12-25T17:01:00.000Z", due)).toBe("DEADLINE_MOVED");
  expect(ending("2099-01-01T00:00:00.000Z", null)).toBeNull();
});
