import { describe, expect, test } from "vitest";
import { applyGroups } from "@/modules/scheduling/groups";
import { planSchedule } from "@/modules/scheduling/plan";
import type { SchedulingBlock, SchedulingInput } from "@/modules/scheduling/types";
import { type RuleCode, validate } from "@/modules/scheduling/validate";
import { applied, at, block, everyDay, input, item, span } from "./scheduling-fixtures";

// Một lịch đúng, rồi làm hỏng từng thứ một.
const given = input({
  now: at("08:10"), limits: { dailyCapMin: 200, minSessionMin: 25, maxSessionMin: 90, breakMin: 10 },
  window: { startAt: at("00:00"), endAt: at("00:00", 6) }, trigger: { kind: "balance_hub_workload", hubId: "h" },
  availability: { rules: [...everyDay("08:00", "18:00"), ...everyDay("12:00", "13:00", "break")], exceptions: [{ ...span("16:00", "16:30"), kind: "busy" }] },
  fixed: [span("14:00", "15:00")],
  items: [
    item("A", 60, { hubId: "h", dueAt: at("17:00", 5) }), item("whole", 60, { hubId: "h", splittable: false }), item("after", 30, { hubId: "h", waitsFor: ["A"] }),
    item("unknown", null, { hubId: "h" }), item("mine", 60),
  ],
  blocks: [block("started", "mine", "08:00", "08:20"), block("locked", "mine", "17:00", "17:30", { locked: true }), block("other", "mine", "09:00", "09:30", { day: 5 })],
});
const good: SchedulingBlock[] = [
  ...given.blocks, block("a", "A", "09:00", "10:00"), block("w", "whole", "10:10", "11:10"), block("f", "after", "11:20", "11:50"),
];
const rules = (blocks: SchedulingBlock[], from: SchedulingInput = given) => [...new Set(validate(from, blocks).map(({ rule }) => rule))];
const change = (id: string, more: Partial<SchedulingBlock>) => good.map((one) => (one.id === id ? { ...one, ...more } : one));

test("lịch đúng thì không có lỗi", () => expect(validate(given, good)).toEqual([]));

describe("bắt được từng loại lỗi", () => {
  const cases: [RuleCode, string, SchedulingBlock[]][] = [
    ["LOCKED_CHANGED", "dời phiên khóa", change("locked", span("16:30", "17:00"))],
    ["LOCKED_CHANGED", "bỏ phiên khóa", good.filter(({ id }) => id !== "locked")],
    ["LOCKED_CHANGED", "mở khóa", change("locked", { locked: false })],
    ["STARTED_CHANGED", "đổi phiên đang diễn ra", change("started", span("08:00", "08:40"))],
    ["OUT_OF_SCOPE", "dời phiên của việc ngoài Hub", change("other", span("10:00", "10:30", 5))],
    ["OUT_OF_SCOPE", "thêm phiên cho việc ngoài Hub", [...good, block("x", "mine", "10:00", "10:30", { day: 5 })]],
    ["DUPLICATE_ID", "hai phiên cùng mã", [...good, good[0]!]],
    ["BAD_INTERVAL", "kết thúc trước khi bắt đầu", change("a", span("10:00", "09:00"))],
    ["UNKNOWN_ITEM", "phiên của việc không có", [...good, block("x", "không có", "13:00", "13:30")]],
    ["NOT_PLACEABLE", "việc chưa có ước lượng", [...good, block("x", "unknown", "13:00", "13:30")]],
    ["PAST", "trước bây giờ", change("w", span("07:00", "08:00"))],
    ["OUT_OF_WINDOW", "ngoài khoảng đã chọn", change("w", span("09:00", "10:00", 6))],
    ["OFF_GRID", "không tròn 5 phút", change("f", span("11:21", "11:51"))],
    ["NOT_AVAILABLE", "ngoài giờ rảnh", change("f", span("18:00", "18:30"))],
    ["NOT_AVAILABLE", "vào giờ nghỉ", change("f", span("12:30", "13:00"))],
    ["NOT_AVAILABLE", "vào giờ bận", change("f", span("16:00", "16:30"))],
    ["FIXED_CLASH", "trùng giờ học", change("f", span("14:45", "15:15"))],
    ["OVERLAP", "chồng phiên khác", change("w", span("09:30", "10:30"))],
    ["NO_BREAK", "sát phiên khác", change("w", span("10:05", "11:05"))],
    ["DAILY_CAP", "quá giới hạn ngày", change("a", span("09:00", "10:00")).concat(block("x", "A", "15:00", "15:45"))],
    ["TOO_SHORT", "phiên quá ngắn", change("a", span("09:00", "09:20"))],
    ["TOO_LONG", "phiên quá dài", change("a", span("08:15", "10:00"))],
    ["SPLIT", "chia việc không cho chia", [...change("w", span("10:10", "10:40")), block("x", "whole", "13:00", "13:30")]],
    ["TOO_MUCH", "xếp thừa phút", [...good, block("x", "A", "13:00", "13:30")]],
    ["AFTER_DUE", "sau hạn", change("a", span("17:00", "18:00", 5))],
    ["DEPENDENCY", "trước việc cần trước", change("f", span("08:20", "08:50"))],
    ["DEPENDENCY", "việc cần trước chưa xếp đủ", change("a", span("09:00", "09:30"))],
  ];
  test.each(cases)("%s: %s", (rule, _, blocks) => expect(rules(blocks)).toContain(rule));

  test("mỗi luật đều có ít nhất một ca", () => {
    const all: Record<RuleCode, true> = {
      DUPLICATE_ID: true, BAD_INTERVAL: true, UNKNOWN_ITEM: true, LOCKED_CHANGED: true, STARTED_CHANGED: true, OUT_OF_SCOPE: true, NOT_PLACEABLE: true,
      PAST: true, OUT_OF_WINDOW: true, OFF_GRID: true, NOT_AVAILABLE: true, FIXED_CLASH: true, OVERLAP: true, NO_BREAK: true, DAILY_CAP: true, TOO_SHORT: true,
      TOO_LONG: true, SPLIT: true, TOO_MUCH: true, AFTER_DUE: true, DEPENDENCY: true,
    };
    expect(new Set(cases.map(([rule]) => rule))).toEqual(new Set(Object.keys(all)));
  });
});

test("lỗi có sẵn ở phiên không đổi không làm lịch bị từ chối", () => {
  const old = input({ items: [item("A", 60), item("B", 30)], fixed: [span("08:00", "09:00")], blocks: [block("a", "A", "08:00", "09:00")] });
  expect(rules([...old.blocks, block("b", "B", "09:30", "10:00")], old)).toEqual([]);
});

test("chọn một phần: mỗi nhóm đứng riêng được, thay đổi cần nhau thì cùng nhóm", () => {
  const from = input({
    fixed: [span("08:00", "09:00")], items: [item("A", 60), item("B", 60), item("C", 30)],
    blocks: [block("a", "A", "08:00", "09:00"), block("b", "B", "09:10", "10:10")],
  });
  const { groups } = planSchedule(from);
  expect(groups.map((group) => group.changes.map((change) => change.itemId))).toEqual([["A"], ["C"]]);
  for (const group of groups) expect(validate(from, applyGroups(from.blocks, [group]))).toEqual([]);
  expect(applied(from, { groups: [] })).toEqual(from.blocks);
});

test("phiên trong đề xuất đã bắt đầu lúc áp dụng thì bị từ chối", () => {
  const from = input({ items: [item("A", 60)] });
  const blocks = applied(from, planSchedule(from));
  expect(rules(blocks, { ...from, now: at("08:05") })).toContain("PAST");
});
