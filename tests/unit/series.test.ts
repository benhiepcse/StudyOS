import { describe, expect, it } from "vitest";
import { blockConflict, findClashes, type Slot } from "@/modules/calendar/domain";
import {
  carryExceptions,
  changeRule,
  expandSeries,
  type Rule,
  ruleProblem,
  type Series,
  type SeriesException,
} from "@/modules/calendar/series";
import { dayRange } from "@/shared/time/range";

const VN = "Asia/Ho_Chi_Minh";
const day = (date: string) => Temporal.PlainDate.from(date);
/** Từ ngày đầu đến hết ngày cuối. */
const days = (from: string, to: string, tz = VN) => ({ from: dayRange(day(from), tz).from, to: dayRange(day(to), tz).to });

/** Thứ Tư 07:00–09:00. 02/01/2030 là thứ Tư. */
const series = (fields: Partial<Series> = {}): Series => ({
  id: "s1", subjectId: null, kind: "class", title: "Toán", weekday: 3, localStart: "07:00", localEnd: "09:00", timezone: VN,
  startDate: "2030-01-01", endDate: "2030-05-31", intervalWeeks: 1, location: "A1", notes: null, version: 1, ...fields,
});
const cancelled = (occurrenceDate: string): SeriesException => ({
  occurrenceDate, action: "cancelled", startAt: null, endAt: null, location: null,
});
const moved = (occurrenceDate: string, startAt: string, endAt: string, location: string | null = null): SeriesException => ({
  occurrenceDate, action: "moved", startAt, endAt, location,
});
const dates = (s: Series, ex: SeriesException[] = [], range?: ReturnType<typeof days>) => expandSeries(s, ex, range).map((o) => o.originalDate);
const JANUARY = days("2030-01-01", "2030-01-31");

describe("expandSeries", () => {
  it("buổi đầu là thứ khớp đầu tiên từ startDate trở đi, tính cả chính ngày đó", () => {
    expect(dates(series(), [], JANUARY)).toEqual(["2030-01-02", "2030-01-09", "2030-01-16", "2030-01-23", "2030-01-30"]);
    expect(dates(series({ startDate: "2030-01-02" }))[0]).toBe("2030-01-02");
    expect(dates(series({ startDate: "2030-01-03" }))[0]).toBe("2030-01-09");
    expect(dates(series({ weekday: 0 }))[0]).toBe("2030-01-06"); // Chủ nhật
  });

  it("cách tuần đếm từ buổi đầu, xem từ giữa kỳ vẫn đúng nhịp", () => {
    const s = series({ startDate: "2030-01-03", intervalWeeks: 2 });
    expect(dates(s, [], days("2030-01-01", "2030-02-10"))).toEqual(["2030-01-09", "2030-01-23", "2030-02-06"]);
    expect(dates(s, [], days("2030-01-14", "2030-01-20"))).toEqual([]);
    expect(dates(s, [], days("2030-01-21", "2030-01-27"))).toEqual(["2030-01-23"]);
  });

  it("tính cả buổi rơi đúng endDate", () => {
    expect(dates(series({ endDate: "2030-01-16" }))).toEqual(["2030-01-02", "2030-01-09", "2030-01-16"]);
    expect(dates(series({ endDate: "2030-01-15" }))).toEqual(["2030-01-02", "2030-01-09"]);
  });

  it("khóa, giờ và địa điểm của một buổi", () => {
    expect(expandSeries(series(), [], days("2030-01-09", "2030-01-09"))).toEqual([{
      key: "series:s1:2030-01-09", seriesId: "s1", originalDate: "2030-01-09",
      startAt: "2030-01-09T00:00:00.000Z", endAt: "2030-01-09T02:00:00.000Z", location: "A1", moved: false,
    }]);
  });

  it("buổi hủy không có; buổi dời giữ khóa gốc và chỉ hiện một lần", () => {
    const ex = [cancelled("2030-01-09"), moved("2030-01-16", "2030-01-17T03:00:00+00:00", "2030-01-17T05:00:00+00:00", "B2")];
    const all = expandSeries(series(), ex, JANUARY);
    expect(all.map((o) => o.originalDate)).toEqual(["2030-01-02", "2030-01-16", "2030-01-23", "2030-01-30"]);
    expect(all[1]).toEqual({
      key: "series:s1:2030-01-16", seriesId: "s1", originalDate: "2030-01-16",
      startAt: "2030-01-17T03:00:00.000Z", endAt: "2030-01-17T05:00:00.000Z", location: "B2", moved: true,
    });
  });

  it("buổi dời từ ngoài vào trong khoảng thì có, dời ra ngoài thì không", () => {
    const ex = [moved("2030-01-30", "2030-01-10T03:00:00Z", "2030-01-10T05:00:00Z")];
    expect(dates(series(), ex, days("2030-01-07", "2030-01-13"))).toEqual(["2030-01-09", "2030-01-30"]);
    expect(dates(series(), ex, days("2030-01-28", "2030-02-03"))).toEqual([]);
    // Dời ra sau ngày cuối của quy tắc cũng vẫn tìm được.
    const late = [moved("2030-01-02", "2031-01-10T03:00:00Z", "2031-01-10T05:00:00Z")];
    expect(dates(series(), late, days("2031-01-10", "2031-01-10"))).toEqual(["2030-01-02"]);
  });

  it("chỉ đổi địa điểm thì không phải là dời; chữ rỗng là buổi này không có địa điểm", () => {
    const at = (location: string | null) =>
      expandSeries(series(), [moved("2030-01-09", "2030-01-09T00:00:00Z", "2030-01-09T02:00:00Z", location)], days("2030-01-09", "2030-01-09"))[0];
    expect(at("B2")).toMatchObject({ location: "B2", moved: false });
    expect(at("")).toMatchObject({ location: null });
    expect(at(null)).toMatchObject({ location: "A1" });
  });

  it("ngoại lệ không ứng với buổi nào của quy tắc thì bị bỏ qua", () => {
    const stray = moved("2030-01-10", "2030-01-11T03:00:00Z", "2030-01-11T05:00:00Z");
    expect(dates(series(), [stray], days("2030-01-10", "2030-01-12"))).toEqual([]);
  });

  it("giờ địa phương giữ nguyên qua đổi giờ mùa ở London", () => {
    const s = series({ timezone: "Europe/London", localStart: "09:00", localEnd: "10:00" });
    const range = days("2030-03-25", "2030-04-07", "Europe/London"); // đổi giờ ngày 31/03
    expect(expandSeries(s, [], range).map((o) => o.startAt)).toEqual(["2030-03-27T09:00:00.000Z", "2030-04-03T08:00:00.000Z"]);
  });

  it("buổi rơi vào giờ bị bỏ qua vẫn có độ dài dương", () => {
    // New York, Chủ nhật 10/03/2030: 02:00 nhảy tới 03:00.
    const s = series({ weekday: 0, timezone: "America/New_York", localStart: "02:30", localEnd: "03:00" });
    const [o] = expandSeries(s, [], days("2030-03-10", "2030-03-10", "America/New_York"));
    expect([o.startAt, o.endAt]).toEqual(["2030-03-10T07:30:00.000Z", "2030-03-10T08:00:00.000Z"]);
  });

  it("khoảng xem theo múi giờ khác múi giờ của quy tắc", () => {
    // 07:00 thứ Tư ở Việt Nam là tối thứ Ba ở New York.
    const tz = "America/New_York";
    expect(dates(series(), [], days("2030-01-08", "2030-01-08", tz))).toEqual(["2030-01-09"]);
    expect(dates(series(), [], days("2030-01-09", "2030-01-09", tz))).toEqual([]);
  });

  it("khoảng xem 90 ngày cho 13 buổi", () => {
    expect(dates(series(), [], days("2030-01-01", "2030-03-31"))).toHaveLength(13);
  });
});

describe("đổi quy tắc", () => {
  const MONDAY = 1;
  const change = (s: Rule, patch: object, from?: string, weekStart = MONDAY) => ({ ...series(), ...changeRule(s, patch, weekStart, from) });

  it("từ một buổi trở đi: bắt đầu đúng ngày đó, nhịp cách tuần không lệch", () => {
    const s = series({ intervalWeeks: 2 }); // 02/01, 16/01, 30/01, 13/02…
    const after = change(s, { localStart: "08:00" }, "2030-01-16");
    expect(after).toMatchObject({ startDate: "2030-01-16", localStart: "08:00", localEnd: "09:00", endDate: s.endDate });
    expect(dates(after)).toEqual(dates(s).slice(1));
  });

  /** Số thứ tự tuần, theo ngày đầu tuần trong hồ sơ. */
  const weekOf = (date: string, weekStart: number) => {
    const first = day("2000-01-02").add({ days: weekStart }); // 02/01/2000 là Chủ nhật
    return Math.floor(first.until(day(date), { largestUnit: "days" }).days / 7);
  };
  const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
  it.each([[1, 1], [1, 0], [2, 1], [2, 0]])("đổi thứ, cách %i tuần, tuần bắt đầu thứ %i: đủ số buổi, mỗi buổi trong đúng tuần của nó", (intervalWeeks, weekStart) => {
    for (const s of [
      series({ intervalWeeks }), // hai đầu còn dư ngày
      series({ intervalWeeks, startDate: "2030-01-02", endDate: "2030-02-27" }), // hai đầu đúng vào một buổi
      series({ intervalWeeks, startDate: "2030-01-02", endDate: "2030-01-02" }), // chỉ một buổi
    ]) {
      for (const weekday of EVERY_DAY.filter((value) => value !== s.weekday)) {
        for (const from of [undefined, ...dates(s).slice(0, 4)]) {
          const after = dates(change(s, { weekday }, from, weekStart));
          const expected = dates(s).filter((date) => !from || date >= from);
          expect(after.every((date) => day(date).dayOfWeek % 7 === weekday)).toBe(true);
          expect(after.map((date) => weekOf(date, weekStart))).toEqual(expected.map((date) => weekOf(date, weekStart)));
        }
        expect(change(s, { weekday }, dates(s)[0], weekStart)).toEqual(change(s, { weekday }, undefined, weekStart));
      }
    }
  });

  it("đổi thứ hai lần rồi đổi về: đúng các buổi cũ; đổi thứ của lịch dài 366 ngày vẫn trong giới hạn", () => {
    const s = series({ startDate: "2030-01-02", endDate: "2030-02-27", intervalWeeks: 2 });
    const back = change(change(change(s, { weekday: 5 }), { weekday: 1 }), { weekday: 3 });
    expect(dates(back)).toEqual(dates(s));
    const long = series({ startDate: "2030-01-02", endDate: "2031-01-03" }); // 366 ngày
    for (const weekday of EVERY_DAY) expect(ruleProblem(change(long, { weekday }))).toBeNull();
  });

  it("đổi thứ cùng lúc với số tuần: đủ các buổi mà riêng việc đổi số tuần cho ra", () => {
    const s = series({ intervalWeeks: 2, startDate: "2030-01-02", endDate: "2030-02-12" });
    const weekly = dates(change(s, { intervalWeeks: 1 }));
    expect(dates(change(s, { intervalWeeks: 1, weekday: 5 })).map((date) => weekOf(date, 1))).toEqual(weekly.map((date) => weekOf(date, 1)));
  });

  it("ngày do người dùng gửi là giới hạn, kể cả khi đổi thứ", () => {
    const s = series({ startDate: "2030-01-02", endDate: "2030-02-27" });
    expect(change(s, { weekday: 1, startDate: "2030-01-10" })).toMatchObject({ startDate: "2030-01-10", endDate: "2030-02-25" });
    expect(dates(change(s, { weekday: 1, startDate: "2030-01-10" }))[0]).toBe("2030-01-14");
    expect(change(s, { weekday: 5, endDate: "2030-02-28" })).toMatchObject({ startDate: "2030-01-04", endDate: "2030-02-28" });
    // Form gửi lại ngày cũ không phải là chọn ngày mới.
    expect(change(s, { weekday: 1, startDate: s.startDate, endDate: s.endDate })).toMatchObject({ startDate: "2029-12-31", endDate: "2030-02-25" });
  });

  it("tuần bắt đầu theo hồ sơ: Chủ nhật có thể đứng trước hoặc sau", () => {
    expect(change(series(), { weekday: 0 }, "2030-01-16", 1).startDate).toBe("2030-01-20");
    expect(change(series(), { weekday: 0 }, "2030-01-16", 0).startDate).toBe("2030-01-13");
  });

  it("không đổi thứ thì ngày đầu và ngày cuối giữ nguyên", () => {
    expect(change(series(), { localEnd: "10:00", weekday: 3 })).toMatchObject({ startDate: "2030-01-01", endDate: "2030-05-31" });
  });

  it("ruleProblem: quy tắc phải có buổi, độ dài và khoảng ngày trong giới hạn", () => {
    expect(ruleProblem(series())).toBeNull();
    const field = (fields: Partial<Series>) => ruleProblem(series(fields))?.field;
    expect(field({ localEnd: "07:00" })).toBe("localEnd");
    expect(field({ localEnd: "19:00" })).toBeUndefined();
    expect(field({ localEnd: "19:01" })).toBe("localEnd");
    expect(field({ endDate: "2029-12-31" })).toBe("endDate");
    expect(field({ endDate: "2030-01-01" })).toBe("endDate"); // không có thứ Tư nào
    expect(field({ endDate: "2030-01-02" })).toBeUndefined();
    expect(field({ endDate: "2031-01-02" })).toBeUndefined(); // 366 ngày
    expect(field({ endDate: "2031-01-03" })).toBe("endDate");
    // Chỉ xảy ra khi đổi thứ đẩy một đầu ra ngoài những năm mà app nhận.
    expect(field({ startDate: "1999-12-29", endDate: "2000-02-01" })).toBe("weekday");
    expect(field({ startDate: "2099-12-01", endDate: "2100-01-01" })).toBe("weekday");
  });
});

describe("ngoại lệ đi theo quy tắc mới", () => {
  const ex = [cancelled("2030-01-09"), moved("2030-01-16", "2030-01-17T03:00:00Z", "2030-01-17T05:00:00Z", "B2")];

  it("còn buổi thì giữ nguyên, hết buổi thì bỏ", () => {
    const s = series();
    expect(carryExceptions(s, { ...s, localStart: "08:00" }, ex)).toEqual({ kept: ex, dropped: [] });
    expect(carryExceptions(s, { ...s, weekday: 5 }, ex)).toEqual({ kept: [], dropped: ["2030-01-09", "2030-01-16"] });
    expect(carryExceptions(s, { ...s, intervalWeeks: 2 }, ex)).toEqual({ kept: [ex[1]], dropped: ["2030-01-09"] });
    expect(carryExceptions(s, { ...s, endDate: "2030-01-15" }, ex)).toEqual({ kept: [ex[0]], dropped: ["2030-01-16"] });
  });

  it("buổi chỉ đổi địa điểm vẫn theo giờ mới của quy tắc", () => {
    const s = series();
    const place = moved("2030-01-09", "2030-01-09T00:00:00+00:00", "2030-01-09T02:00:00+00:00", "B2");
    expect(carryExceptions(s, { ...s, localStart: "08:00" }, [place]).kept).toEqual([
      moved("2030-01-09", "2030-01-09T01:00:00.000Z", "2030-01-09T02:00:00.000Z", "B2"),
    ]);
  });

  it("đổi giờ từ chính buổi đã dời: buổi đó theo giờ mới, không đứng yên ở chỗ đã dời", () => {
    const s = series();
    const after = { ...s, localStart: "08:00", startDate: "2030-01-16" };
    expect(carryExceptions(s, after, [ex[1]], "2030-01-16")).toEqual({ kept: [], dropped: ["2030-01-16"] });
    // Không đổi giờ thì vẫn ở chỗ đã dời; buổi đã hủy không bao giờ sống lại.
    expect(carryExceptions(s, { ...s, startDate: "2030-01-16" }, [ex[1]], "2030-01-16").kept).toEqual([ex[1]]);
    // Đổi địa điểm từ buổi này: địa điểm riêng của chính nó nhường chỗ, giờ đã dời thì giữ.
    expect(carryExceptions(s, { ...s, startDate: "2030-01-16", location: "C3" }, [ex[1]], "2030-01-16").kept).toEqual([
      { ...ex[1], location: null },
    ]);
    const gone = cancelled("2030-01-16");
    expect(carryExceptions(s, after, [gone], "2030-01-16").kept).toEqual([gone]);
  });
});

describe("trùng lịch", () => {
  const slot = (ref: string, start: string, end: string, type: Slot["type"] = "event"): Slot => ({
    ref, type, id: ref.split("/")[0], title: ref, startAt: `2030-01-07T${start}:00.000Z`, endAt: `2030-01-07T${end}:00.000Z`,
  });

  it("chạm đầu cuối không phải là trùng; không trùng với chính nó; gộp theo từng mục", () => {
    const mine = [slot("m/1", "08:00", "10:00", "series"), slot("m/2", "12:00", "13:00", "series")];
    const others = [
      ...mine,
      slot("touch", "10:00", "12:00"),
      slot("s/2", "12:30", "14:00", "series"),
      slot("s/1", "09:00", "09:30", "series"),
    ];
    expect(findClashes(mine, others)).toEqual([{
      itemId: "m", type: "series", id: "s", title: "s/1", count: 2,
      startAt: "2030-01-07T09:00:00.000Z", endAt: "2030-01-07T09:30:00.000Z",
    }]);
  });

  it("phiên trùng lịch cố định → OVERLAP; vừa trễ hạn vừa trùng → DEADLINE_MOVED; phiên không chiếm chỗ thì không trùng", () => {
    const block = { startAt: "2030-01-07T08:00:00.000Z", endAt: "2030-01-07T10:00:00.000Z", displaced: false };
    const [inside, touching] = [slot("e", "09:00", "11:00"), slot("e", "10:00", "11:00")];
    expect(blockConflict(block, null, [inside])).toBe("OVERLAP");
    expect(blockConflict(block, null, [touching])).toBeNull();
    expect(blockConflict(block, "2030-01-07T09:00:00.000Z", [inside])).toBe("DEADLINE_MOVED");
    expect(blockConflict({ ...block, displaced: true }, null, [inside])).toBeNull();
  });
});
