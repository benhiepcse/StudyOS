import { describe, expect, test } from "vitest";
import { applyGroups } from "@/modules/scheduling/groups";
import { optionInput } from "@/modules/scheduling/options";
import { planSchedule } from "@/modules/scheduling/plan";
import type { OptionKind, SchedulingInput } from "@/modules/scheduling/types";
import { validate } from "@/modules/scheduling/validate";
import { scheduleWarnings } from "@/modules/scheduling/warnings";
import { applied, at, block, everyDay, input, item, show, span } from "./scheduling-fixtures";

/** Chạy, kiểm lại, và trả lịch mới dạng chữ. */
const run = (given: SchedulingInput) => {
  const result = planSchedule(given);
  const blocks = applied(given, result);
  expect(validate(given, blocks)).toEqual([]);
  expect(planSchedule({ ...given, blocks }).groups).toEqual([]);
  return { ...result, blocks, plan: show(blocks), kinds: result.groups.flatMap((group) => group.changes.map((change) => change.kind)) };
};
const twoWeeks = { startAt: at("00:00"), endAt: at("00:00", 18) };
const noBreak = { dailyCapMin: 240, minSessionMin: 25, maxSessionMin: 90, breakMin: 0 };

describe("ví dụ trong PRD", () => {
  test("rảnh 08:00–12:00, học tới 10:00: chỉ xếp trong 10:00–12:00", () => {
    const { plan, unscheduled } = run(input({ fixed: [span("08:00", "10:00")], items: [item("A", 180)] }));
    expect(plan).toEqual(["04 10:00-11:30 A"]);
    expect(unscheduled).toEqual([{ itemId: "A", reason: "SESSION_TOO_SHORT", missingMin: 90, blockedBy: [] }]);
  });

  // Hôm nay rảnh đúng 2 giờ và đã kín Task A, hạn ngày kia. Complete Today cho Task B 3 giờ.
  const given = input({
    availability: { rules: everyDay("10:00", "12:00"), exceptions: [] }, limits: noBreak,
    trigger: { kind: "prioritize_task", itemId: "B", target: "today" },
    items: [item("A", 120, { dueAt: at("23:00", 6), priority: "low" }), item("B", 180)], blocks: [block("a", "A", "10:00", "12:00")],
  });
  const result = planSchedule(given);
  const option = (kind: OptionKind) => result.options.find((one) => one.kind === kind)!;
  const after = (kind: OptionKind) => show(applyGroups(given.blocks, option(kind).groups));

  test("Complete Today không tự đổi gì khi thiếu giờ", () => {
    expect(result.groups).toEqual([]);
    expect(result.unscheduled).toEqual([{ itemId: "B", reason: "NO_FREE_TIME", missingMin: 180, blockedBy: [] }]);
    expect(result.options.map(({ kind }) => kind)).toEqual(["defer_lower_priority", "reduce_estimate", "extend_availability", "accept_shortfall"]);
    expect(option("accept_shortfall")).toMatchObject({ groups: [], missingMin: 180 });
  });

  test("dời A: B làm 2 giờ hôm nay, 1 giờ còn lại vào ngày sau, A vẫn kịp hạn", () => {
    expect(option("defer_lower_priority")).toMatchObject({ placedMin: 120, laterMin: 60, missingMin: 0, movedItemIds: ["A"] });
    expect(after("defer_lower_priority")).toEqual(["04 10:00-11:30 B", "04 11:30-12:00 B", "05 10:00-11:00 B", "05 11:00-12:00 A", "06 10:00-11:00 A"]);
  });

  test("hoặc thêm đúng 1 giờ rảnh hôm nay", () => {
    const { addAvailability, placedMin } = option("extend_availability");
    expect(placedMin).toBe(180);
    expect(addAvailability).toEqual([{ ...span("08:00", "09:00"), kind: "available" }]);
  });

  test("mọi phương án đều hợp lệ trong phạm vi của nó", () => {
    for (const one of result.options) expect(validate(optionInput(given, one), applyGroups(given.blocks, one.groups)), one.kind).toEqual([]);
  });
});

describe("đặt chỗ", () => {
  test("ít thời gian dư trước, rồi ưu tiên, rồi hạn, rồi mã", () => {
    const { plan } = run(input({
      items: [item("z", 30), item("low", 30, { priority: "low" }), item("high", 30, { priority: "high" }), item("due", 30, { dueAt: at("12:00", 5) }), item("a", 30)],
    }));
    expect(plan).toEqual(["04 08:00-08:30 due", "04 08:40-09:10 high", "04 09:20-09:50 a", "04 10:00-10:30 z", "04 10:40-11:10 low"]);
  });

  test("phiên cuối không ngắn hơn phiên ngắn nhất, trừ khi cả việc ngắn hơn thế", () => {
    expect(run(input({ items: [item("A", 100)] })).plan).toEqual(["04 08:00-09:15 A", "04 09:25-09:50 A"]);
    expect(run(input({ items: [item("A", 10)] })).plan).toEqual(["04 08:00-08:10 A"]);
  });

  test("không cho chia thì xếp liền một phiên, dù dài hơn phiên dài nhất", () => {
    const whole = { splittable: false };
    expect(run(input({ items: [item("A", 150, whole)] })).plan).toEqual(["04 08:00-10:30 A"]);
    expect(run(input({ items: [item("A", 150, whole)], fixed: [span("10:00", "10:30")] })).unscheduled[0]).toMatchObject({ reason: "SESSION_TOO_SHORT", missingMin: 150 });
  });

  test("giới hạn ngày tính cả phiên đã qua và phiên khóa", () => {
    const { plan, unscheduled } = run(input({
      now: at("09:00"), items: [item("A", 120), item("B", 60)], limits: { ...noBreak, dailyCapMin: 120 },
      blocks: [block("old", "C", "06:00", "06:30"), block("lock", "B", "11:00", "12:00", { locked: true })],
    }));
    expect(plan).toEqual(["04 06:00-06:30 C", "04 09:00-09:30 A", "04 11:00-12:00 B"]);
    expect(unscheduled).toEqual([{ itemId: "A", reason: "DAILY_CAP", missingMin: 90, blockedBy: [] }]);
  });

  test("bắt đầu tròn 5 phút, không trước bây giờ, nghỉ sau phiên đang diễn ra", () => {
    expect(run(input({ now: "2027-01-04T08:01:30.000Z", items: [item("A", 30)] })).plan).toEqual(["04 08:05-08:35 A"]);
    const ongoing = run(input({ now: at("08:20"), items: [item("A", 60)], blocks: [block("a", "A", "08:00", "08:30")] }));
    expect(ongoing.plan).toEqual(["04 08:00-08:30 A", "04 08:40-09:10 A"]);
  });

  test("hạn đúng lúc chỗ trống bắt đầu thì không có chỗ; không xếp sau hạn", () => {
    const { plan, unscheduled } = run(input({ now: at("07:00"), items: [item("A", 60, { dueAt: at("08:00") })] }));
    expect(plan).toEqual([]);
    expect(unscheduled).toEqual([{ itemId: "A", reason: "AFTER_DEADLINE", missingMin: 60, blockedBy: [] }]);
  });

  test("việc đã trễ vẫn được xếp và có nhãn trễ", () => {
    const { groups } = run(input({ items: [item("A", 60, { dueAt: at("08:00", 3) })] }));
    expect(groups[0]!.changes[0]).toMatchObject({ kind: "create", late: true });
  });

  test("không có giờ rảnh nào, chưa có ước lượng, và lý do do server đưa vào", () => {
    const none = { rules: [], exceptions: [] };
    expect(run(input({ availability: none, items: [item("A", 60)] })).unscheduled[0]).toMatchObject({ reason: "NO_FREE_TIME", missingMin: 60 });
    const { plan, unscheduled } = run(input({ items: [item("A", null), item("B", 60, { cannotPlace: "BLOCKED_BY_DEPENDENCY" })], blocks: [block("a", "A", "09:00", "10:00")] }));
    expect(plan).toEqual(["04 09:00-10:00 A"]);
    expect(unscheduled.map(({ itemId, reason, missingMin }) => [itemId, reason, missingMin])).toEqual([["A", "NEEDS_ESTIMATE", null], ["B", "BLOCKED_BY_DEPENDENCY", 60]].sort());
  });

  test("bận và nghỉ thắng rảnh thêm", () => {
    const { plan } = run(input({
      items: [item("A", 240)], limits: { ...noBreak, dailyCapMin: 600 },
      availability: {
        rules: [...everyDay("08:00", "09:00"), ...everyDay("12:00", "13:00", "break")],
        exceptions: [{ ...span("11:00", "14:00"), kind: "available" }, { ...span("13:30", "14:00"), kind: "busy" }, { ...span("08:30", "09:00"), kind: "break" }],
      },
    }));
    expect(plan).toEqual(["04 08:00-08:30 A", "04 11:00-12:00 A", "04 13:00-13:30 A"]);
  });
});

describe("giữ yên lịch cũ", () => {
  test("phiên còn hợp lệ đứng yên, phiên trùng giờ học bị dời", () => {
    const { plan, kinds } = run(input({
      items: [item("A", 60), item("B", 60)], fixed: [span("10:00", "11:00")], blocks: [block("a", "A", "11:00", "12:00"), block("b", "B", "10:30", "11:30")],
    }));
    expect(plan).toEqual(["04 08:00-09:00 B", "04 11:00-12:00 A"]);
    expect(kinds).toEqual(["move"]);
  });

  test("hai phiên tự đặt sát nhau và phiên dài hơn phiên dài nhất vẫn đứng yên", () => {
    expect(run(input({ items: [item("A", 120), item("B", 30)], blocks: [block("a", "A", "09:00", "11:00"), block("b", "B", "11:00", "11:30")] })).groups).toEqual([]);
  });

  test("thừa phút thì cắt phiên cuối", () => {
    const { plan, kinds } = run(input({ items: [item("A", 90)], blocks: [block("a", "A", "08:00", "09:00"), block("b", "A", "10:00", "11:00")] }));
    expect([plan, kinds]).toEqual([["04 08:00-09:00 A", "04 10:00-10:30 A"], ["resize"]]);
  });

  test("thiếu ít phút thì kéo dài phiên đang có", () => {
    expect(run(input({ items: [item("A", 70)], blocks: [block("a", "A", "09:00", "10:00")] })).plan).toEqual(["04 09:00-10:10 A"]);
  });

  test("việc sắp trễ đẩy được phiên của việc còn nhiều thời gian; cả hai là một nhóm", () => {
    const given = input({
      window: twoWeeks, trigger: { kind: "optimize_range" }, items: [item("late", 60, { dueAt: at("09:00") }), item("calm", 60)],
      blocks: [block("c", "calm", "08:00", "09:00")],
    });
    const { plan, groups } = run(given);
    expect(plan).toEqual(["04 08:00-09:00 late", "05 08:00-09:00 calm"]);
    expect(groups).toHaveLength(1);
  });
});

describe("phiên tự đặt tay", () => {
  const manual = { origin: "manual" as const };
  const evening = (more: Partial<SchedulingInput> = {}) => input({ items: [item("A", 60)], blocks: [block("a", "A", "20:00", "21:00", manual)], ...more });

  test("ngoài giờ rảnh thì đứng yên; phiên do engine xếp ở đó thì bị dời", () => {
    expect(run(evening()).groups).toEqual([]);
    expect(run(evening({ blocks: [block("a", "A", "20:00", "21:00")] })).plan).toEqual(["04 08:00-09:00 A"]);
  });

  test("chỉ bị dời vì trùng giờ, quá giới hạn ngày hoặc sau hạn", () => {
    const moved = ["04 08:00-09:00 A"];
    expect(run(evening({ fixed: [span("20:30", "21:30")] })).plan).toEqual(moved);
    expect(run(evening({ availability: { rules: everyDay("08:00", "12:00"), exceptions: [{ ...span("20:00", "22:00"), kind: "busy" }] } })).plan).toEqual(moved);
    expect(run(evening({ items: [item("A", 60, { dueAt: at("20:30") })] })).plan).toEqual(moved);
    expect(run(evening({ window: { startAt: at("00:00"), endAt: at("00:00", 6) }, limits: { ...noBreak, dailyCapMin: 60 }, blocks: [...evening().blocks, block("x", "X", "06:00", "06:30")] })).plan)
      .toEqual(["04 06:00-06:30 X", "04 08:00-08:30 A", "05 08:00-08:30 A"]);
    // Giờ nghỉ hằng tuần không phải là trùng giờ.
    expect(run(evening({ availability: { rules: [...everyDay("08:00", "12:00"), ...everyDay("20:00", "22:00", "break")], exceptions: [] } })).groups).toEqual([]);
  });

  test("không nhường chỗ cho việc gấp hơn, và cắt ngắn thì vẫn ở đó", () => {
    const { plan } = run(evening({ items: [item("A", 30), item("gấp", 400, { dueAt: at("22:00") })], limits: { ...noBreak, dailyCapMin: 240 } }));
    expect(plan).toContain("04 20:00-20:30 A");
  });
});

describe("cân bằng tuần dời phiên", () => {
  const week = (more: Partial<SchedulingInput>) => input({ window: { startAt: at("00:00"), endAt: at("00:00", 6) }, trigger: { kind: "optimize_range" }, limits: noBreak, ...more });
  const full = ["A", "B", "C", "D"].map((id, i) => block(id, id, `${String(8 + i).padStart(2, "0")}:00`, `${String(9 + i).padStart(2, "0")}:00`, { origin: "manual" }));
  const items = ["A", "B", "C", "D"].map((id) => item(id, 60));

  test("thứ Hai kín, thứ Ba trống: mỗi ngày một nửa, mỗi lần dời là một nhóm", () => {
    const { plan, kinds, groups } = run(week({ items, blocks: full }));
    expect(plan).toEqual(["04 10:00-11:00 C", "04 11:00-12:00 D", "05 08:00-09:00 A", "05 09:00-10:00 B"]);
    expect([kinds, groups.length]).toEqual([["move", "move"], 2]);
  });

  test("hạn, phiên khóa và việc đang chờ không cho dời", () => {
    const due = (id: string) => item(id, 60, { dueAt: at("12:00") });
    expect(run(week({ items: items.map(({ id }) => due(id)), blocks: full })).groups).toEqual([]);
    expect(run(week({ items: [due("A"), due("B"), item("C", 60), due("D")], blocks: full })).plan).toContain("05 08:00-09:00 C");
    expect(run(week({ items, blocks: full.map((one) => ({ ...one, locked: true })) })).groups).toEqual([]);
    const chain = run(week({ items: [item("A", 60), item("B", 60, { waitsFor: ["A"], dueAt: at("12:00") })], blocks: full.slice(0, 2) }));
    expect(chain.groups).toEqual([]);
  });

  test("giảm chưa tới 30 phút thì để yên", () => {
    const blocks = [block("a", "A", "08:00", "08:40"), block("b", "B", "08:00", "08:30", { day: 5 })];
    expect(run(week({ items: [item("A", 40), item("B", 30)], blocks })).groups).toEqual([]);
  });

  test("chọn phiên giúp nhiều nhất để dời ít lần nhất, và không quá 10 lần", () => {
    const blocks = [block("a", "A", "08:00", "08:30"), block("b", "B", "08:30", "10:00"), block("c", "C", "10:00", "11:00")];
    expect(run(week({ items: [item("A", 30), item("B", 90), item("C", 60)], blocks })).kinds).toEqual(["move"]);
    const many = Array.from({ length: 24 }, (_, i) => `t${String(i).padStart(2, "0")}`);
    const time = (i: number) => `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`;
    const given = week({
      items: many.map((id) => item(id, 30)), blocks: many.map((id, i) => block(id, id, time(i), time(i + 1))),
      limits: { ...noBreak, dailyCapMin: 720 }, availability: { rules: everyDay("08:00", "20:00"), exceptions: [] },
    });
    const first = planSchedule(given);
    expect(first.groups.flatMap((group) => group.changes)).toHaveLength(10);
    expect(first.limited.moreToBalance).toBe(true);
    const second = planSchedule({ ...given, blocks: applied(given, first) });
    expect([second.groups.length, second.limited.moreToBalance]).toEqual([2, false]);
  });
});

describe("các nút", () => {
  test("cân bằng: chọn ngày ít giờ nhất còn kịp hạn", () => {
    const { plan } = run(input({
      window: { startAt: at("00:00"), endAt: at("00:00", 7) }, trigger: { kind: "optimize_range" },
      items: [item("A", 180, { dueAt: at("12:00", 5) }), item("B", 60)],
    }));
    expect(plan).toEqual(["04 08:00-09:30 A", "05 08:00-09:30 A", "06 08:00-09:00 B"]);
  });

  test("xếp lại việc trễ và phần việc trong Hub: phiên của việc khác đứng yên dù đang trùng giờ học", () => {
    const shared = {
      window: twoWeeks, fixed: [span("08:00", "09:00")], blocks: [block("x", "X", "08:00", "09:00")],
      items: [item("X", 60), item("late", 60, { dueAt: at("07:00"), hubId: "h1" }), item("other", 60, { hubId: "h2" })],
    };
    const late = run(input({ ...shared, trigger: { kind: "balance_overdue" } }));
    expect(late.plan).toEqual(["04 08:00-09:00 X", "04 09:10-10:10 late"]);
    expect(late.conflicts).toEqual([{ blockId: "x", itemId: "X", with: "fixed", blockId2: null, ...span("08:00", "09:00") }]);
    expect(run(input({ ...shared, trigger: { kind: "balance_hub_workload", hubId: "h2" } })).plan).toEqual(["04 08:00-09:00 X", "04 09:10-10:10 other"]);
  });

  test("một task: hôm nay kéo phiên ngày mai về, sớm nhất kéo phiên lên trước", () => {
    const today = input({ trigger: { kind: "prioritize_task", itemId: "A", target: "today" }, items: [item("A", 60)], blocks: [block("a", "A", "09:00", "10:00", { day: 5 })] });
    expect(run(today)).toMatchObject({ plan: ["04 08:00-09:00 A"], kinds: ["move"], options: [] });
    const soon = { ...today, blocks: [block("a", "A", "11:00", "12:00")] };
    expect(run(soon).groups).toEqual([]);
    expect(run({ ...soon, window: twoWeeks, trigger: { kind: "prioritize_task", itemId: "A", target: "asap" } }).plan).toEqual(["04 08:00-09:00 A"]);
  });

  test("thiếu giờ nhưng còn chỗ: phương án làm được bao nhiêu hay bấy nhiêu", () => {
    const given = input({
      now: at("10:00"), trigger: { kind: "prioritize_task", itemId: "A", target: "today" }, items: [item("A", 180)], limits: noBreak,
    });
    const { options, groups } = planSchedule(given);
    expect(groups).toEqual([]);
    const split = options.find(({ kind }) => kind === "split")!;
    expect(split).toMatchObject({ placedMin: 120, laterMin: 60, missingMin: 0 });
    expect(options.find(({ kind }) => kind === "reduce_estimate")).toMatchObject({ placedMin: 120, missingMin: 60 });
  });

  test("dời tổ hợp nhỏ nhất, việc ưu tiên thấp nhất trước, không dời việc sẽ lỡ hạn hay việc ngang ưu tiên", () => {
    const given = input({
      trigger: { kind: "prioritize_task", itemId: "T", target: "today" }, limits: noBreak,
      items: [item("T", 60, { priority: "high" }), item("same", 60, { priority: "high" }), item("mid", 60), item("low", 60, { priority: "low" }), item("tight", 60, { priority: "low", dueAt: at("12:00") })],
      blocks: [block("1", "same", "08:00", "09:00"), block("2", "mid", "09:00", "10:00"), block("3", "tight", "10:00", "11:00"), block("4", "low", "11:00", "12:00")],
    });
    expect(planSchedule(given).options[0]).toMatchObject({ kind: "defer_lower_priority", movedItemIds: ["low"], missingMin: 0 });
    const bigger = { ...given, items: given.items.map((one) => (one.id === "T" ? { ...one, remainingMin: 120 } : one)) };
    expect(planSchedule(bigger).options[0]).toMatchObject({ kind: "defer_lower_priority", movedItemIds: ["mid", "low"], placedMin: 120 });
  });
});

describe("việc phụ thuộc", () => {
  test("xếp sau việc cần trước, và cùng một nhóm", () => {
    const { plan, groups } = run(input({ items: [item("A", 60, { waitsFor: ["B"], priority: "high" }), item("B", 60)] }));
    expect(plan).toEqual(["04 08:00-09:00 B", "04 09:10-10:10 A"]);
    expect(groups).toHaveLength(1);
  });

  test("việc cần trước là của người khác, chưa xếp đủ, hoặc nằm trong vòng", () => {
    const { unscheduled, plan } = run(input({
      items: [item("A", 30, { waitsFor: ["ngoài"] }), item("B", 30, { waitsFor: ["C"] }), item("C", null), item("D", 30, { waitsFor: ["E"] }), item("E", 30, { waitsFor: ["D"] })],
    }));
    expect(plan).toEqual([]);
    expect(Object.fromEntries(unscheduled.map(({ itemId, reason, blockedBy }) => [itemId, [reason, ...blockedBy]]))).toEqual({
      A: ["BLOCKED_BY_DEPENDENCY", "ngoài"], B: ["BLOCKED_BY_DEPENDENCY", "C"], C: ["NEEDS_ESTIMATE"], D: ["BLOCKED_BY_DEPENDENCY", "E"], E: ["BLOCKED_BY_DEPENDENCY", "D"],
    });
  });

  test("việc đang bị chờ phải xong trước phiên khóa của việc chờ nó", () => {
    const { plan, unscheduled } = run(input({ items: [item("A", 60, { waitsFor: ["B"] }), item("B", 120)], blocks: [block("a", "A", "09:00", "10:00", { locked: true })] }));
    expect(plan).toEqual(["04 08:00-08:50 B", "04 09:00-10:00 A"]);
    expect(unscheduled).toMatchObject([{ itemId: "B", missingMin: 70 }]);
  });
});

describe("múi giờ", () => {
  const NY = "America/New_York";
  const sunday = (localStart: string, localEnd: string) => [{ weekday: 0, localStart, localEnd, kind: "available" as const }];
  const day = (now: string, startAt: string, endAt: string, rules: SchedulingInput["availability"]["rules"]) =>
    input({ now, timezone: NY, window: { startAt, endAt }, limits: { dailyCapMin: 600, minSessionMin: 25, maxSessionMin: 600, breakMin: 0 }, availability: { rules, exceptions: [] }, items: [item("A", 600)] });
  const times = (given: SchedulingInput) => run(given).blocks.map(({ startAt, endAt }) => [startAt.slice(11, 16), endAt.slice(11, 16)]);

  test("ngày mất một giờ: 01:00–04:00 chỉ còn 2 giờ", () => {
    expect(times(day("2027-03-14T05:00:00Z", "2027-03-14T05:00:00Z", "2027-03-15T04:00:00Z", sunday("01:00", "04:00")))).toEqual([["06:00", "08:00"]]);
  });

  test("ngày thừa một giờ: 01:00–03:00 dài 3 giờ, giờ nghỉ 01:00–01:30 lặp hai lần", () => {
    const fall = (rules: SchedulingInput["availability"]["rules"]) => day("2027-11-07T04:00:00Z", "2027-11-07T04:00:00Z", "2027-11-08T05:00:00Z", rules);
    expect(times(fall(sunday("01:00", "03:00")))).toEqual([["05:00", "08:00"]]);
    expect(times(fall([...sunday("01:00", "03:00"), { ...sunday("01:00", "01:30")[0]!, kind: "break" }]))).toEqual([["05:30", "06:00"], ["06:30", "08:00"]]);
  });

  test("khoảng rảnh qua nửa đêm là một chỗ liền, mỗi ngày tính phần của mình", () => {
    const rules = [...everyDay("22:00", "24:00"), ...everyDay("00:00", "01:00")];
    const given = input({ now: at("20:00"), window: { startAt: at("00:00"), endAt: at("00:00", 6) }, availability: { rules, exceptions: [] }, items: [item("A", 180, { splittable: false })] });
    expect(run(given).plan).toEqual(["04 22:00-01:00 A"]);
    // Hôm nay chỉ còn 30 phút của giới hạn: phải bắt đầu từ 23:30.
    const capped = { ...given, items: [item("A", 90, { splittable: false })], limits: { ...given.limits, dailyCapMin: 90 }, blocks: [block("p", "X", "05:00", "06:00")] };
    expect(run(capped).plan).toEqual(["04 05:00-06:00 X", "04 23:30-01:00 A"]);
  });
});

describe("giới hạn dữ liệu", () => {
  test("quá 500 việc thì lấy các việc gấp nhất; quá 31 ngày thì cắt", () => {
    const many = Array.from({ length: 503 }, (_, i) => item(`t${String(i).padStart(3, "0")}`, 30, i === 502 ? { dueAt: at("12:00") } : {}));
    const result = planSchedule(input({ items: many, window: { startAt: at("00:00"), endAt: "2027-03-01T00:00:00Z" } }));
    expect(result.limited).toEqual({ droppedItems: 3, windowEndsAt: "2027-02-04T00:00:00.000Z", moreToBalance: false });
    expect(result.groups[0]!.changes[0]!.itemId).toBe("t502");
  });
});

test("cảnh báo: trùng giờ, ngày quá giới hạn, việc có nguy cơ trễ", () => {
  const { trigger: _t, window: _w, ...rest } = input({
    now: at("09:00"), limits: { ...noBreak, dailyCapMin: 120 }, fixed: [span("10:00", "10:30")],
    items: [item("A", 300, { dueAt: at("12:00", 5) }), item("ok", 60, { dueAt: at("12:00", 5) }), item("late", 60, { dueAt: at("08:00") })],
    blocks: [block("done", "Z", "06:00", "07:00"), block("a", "A", "10:00", "11:00"), block("b", "A", "10:45", "11:15")],
  });
  expect(scheduleWarnings(rest)).toEqual({
    clashes: [{ blockId: "a", itemId: "A", with: "fixed", blockId2: null, ...span("10:00", "10:30") }, { blockId: "a", itemId: "A", with: "block", blockId2: "b", ...span("10:45", "11:00") }],
    overloadedDays: [{ date: "2027-01-04", minutes: 150, capMin: 120 }],
    // Hôm nay còn 60 phút của giới hạn, ngày mai 120.
    atRisk: [{ itemId: "A", missingMin: 120 }],
  });
});
