import { describe, expect, it } from "vitest";
import type { CalendarItem } from "@/modules/calendar/domain";
import type { PlanDTO, PlanGroup, PlanItem, WarningsDTO } from "@/modules/scheduling/dto";
import type { Change } from "@/modules/scheduling/types";
import { canBalance, compareDays, groupText, keptText, nameOf, optionText, type PlanView, requestTitle, spanText, undoText, unscheduledText, warningLines, whyText } from "@/modules/scheduling/view";

// Thứ Hai 28/12/2026, giờ Việt Nam (UTC+7).
const viewer = { timezone: "Asia/Ho_Chi_Minh", today: "2026-12-28" };
const vn = (day: number, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`).toISOString();
const span = (day: number, start: string, end: string) => ({ startAt: vn(day, start), endAt: vn(day, end) });
const item = (id: string, more: Partial<PlanItem> = {}): PlanItem =>
  ({ id, kind: "task", title: `Bài ${id}`, hub: null, priority: "medium", dueAt: null, remainingMin: 90, suggestedMin: null, ...more });
const change = (more: Partial<Change>): Change => ({ kind: "create", blockId: null, itemId: "a", before: null, after: null, late: false, ...more }) as Change;
const group = (id: string, ...changes: Change[]): PlanGroup => ({ id, changes, stale: false });
const plan = (more: Partial<PlanDTO> = {}) => ({ trigger: "optimize_today", createdAt: vn(28, "08:00"), items: { a: item("a"), b: item("b") }, unscheduled: [], ...more }) as PlanDTO;
const view = (groups: PlanGroup[], more: Partial<PlanDTO> = {}, calendar: CalendarItem[] = []): PlanView => ({ plan: plan(more), groups, calendar, viewer });
const placed = (key: string, kind: CalendarItem["kind"], when: ReturnType<typeof span>) => ({ key: `${kind}:${key}`, kind, sourceId: key, title: `Mục ${key}`, ...when }) as CalendarItem;

describe("chữ của đề xuất", () => {
  it("nói ngày giờ theo múi giờ của hồ sơ", () => {
    expect(spanText(span(28, "09:00", "10:30"), viewer)).toBe("Hôm nay, 09:00–10:30");
    expect(spanText({ startAt: vn(28, "23:30"), endAt: vn(29, "00:30") }, viewer)).toBe("Hôm nay, 23:30–00:30");
  });
  it("tên theo nút đã bấm", () => {
    expect(requestTitle({ trigger: "prioritize_task", taskId: "a", target: "asap" })).toBe("Làm sớm nhất có thể");
    expect(requestTitle({ trigger: "balance_overdue" })).toBe("Xếp lại việc trễ");
  });
  it("việc đã xóa có tên chung", () => expect(nameOf({}, "a")).toBe("Một việc không còn xem được"));

  it("lý do của phiên mới: còn bao nhiêu, hạn nào", () => {
    const made = change({ after: span(28, "09:00", "10:00") });
    expect(whyText(made, view([]))).toBe("Việc còn 1 giờ 30, chưa có hạn.");
    expect(whyText(made, view([], { items: { a: item("a", { dueAt: vn(28, "17:00") }) } }))).toBe("Việc còn 1 giờ 30, hạn lúc 17:00, hôm nay.");
    expect(whyText(made, view([], { items: { a: item("a", { dueAt: vn(27, "17:00") }) } }))).toMatch(/đã quá hạn lúc 17:00/);
  });
  it("lý do dời: trùng, sau hạn, nhường chỗ, rồi mới tới câu chung", () => {
    const moved = change({ kind: "move", blockId: "1", before: { ...span(28, "09:00", "10:00"), version: 1 }, after: span(28, "14:00", "15:00") });
    expect(whyText(moved, view([group("1", moved)], {}, [placed("Toán", "class" as CalendarItem["kind"], span(28, "09:30", "11:00"))]))).toBe("Giờ cũ trùng với “Mục Toán”.");
    expect(whyText(moved, view([group("1", moved)], { items: { a: item("a", { dueAt: vn(28, "09:30") }) } }))).toBe("Giờ cũ kết thúc sau hạn.");
    const other = change({ itemId: "b", after: span(28, "09:00", "09:30") });
    expect(whyText(moved, view([group("1", moved, other)]))).toBe("Nhường chỗ cho “Bài b”.");
    expect(whyText(moved, view([group("1", moved)]))).toBe("Để vừa giờ rảnh và giới hạn mỗi ngày của bạn.");
    expect(whyText(moved, view([group("1", moved)], { trigger: "optimize_range" }))).toBe("Để các ngày đều giờ hơn.");
  });
  it("tóm tắt một nhóm", () => {
    expect(groupText(group("1", change({}), change({ kind: "move" }), change({ kind: "move" })))).toBe("Dời 2 phiên, xếp mới 1 phiên");
  });

  it("vì sao chưa xếp được", () => {
    const left = { itemId: "a", missingMin: 60, blockedBy: [] };
    expect(unscheduledText({ ...left, reason: "NO_FREE_TIME" }, {})).toBe("Thiếu 1 giờ. Không còn giờ rảnh.");
    expect(unscheduledText({ ...left, reason: "NEEDS_ESTIMATE", missingMin: null }, {})).toBe("Chưa biết việc này còn cần bao nhiêu phút.");
    expect(unscheduledText({ ...left, reason: "BLOCKED_BY_DEPENDENCY", blockedBy: ["b"] }, { b: item("b") })).toBe("Phải chờ “Bài b” xong trước.");
  });
  it("phương án nói rõ hậu quả", () => {
    const base = { placedMin: 60, laterMin: 0, missingMin: 30, movedItemIds: ["b"], addAvailability: [span(28, "20:00", "21:00")], trigger: null } as unknown as Parameters<typeof optionText>[0];
    const items = plan().items;
    expect(optionText({ ...base, kind: "defer_lower_priority" }, items, viewer)).toBe("Dời “Bài b”, vẫn kịp hạn. Xếp được 1 giờ trong khoảng đã chọn, còn thiếu 30 phút.");
    expect(optionText({ ...base, kind: "extend_availability", movedItemIds: [] }, items, viewer)).toMatch(/^Rảnh thêm hôm nay, 20:00–21:00, chỉ lần này\./);
    expect(optionText({ ...base, kind: "accept_shortfall" }, items, viewer)).toBe("Không đổi gì, việc này còn thiếu 30 phút.");
  });
});

describe("trước và sau", () => {
  const moved = change({ kind: "move", blockId: "1", before: { ...span(28, "09:00", "10:00"), version: 1 }, after: span(29, "09:00", "10:30") });
  const made = change({ itemId: "b", after: span(28, "14:00", "15:00") });
  const groups = [group("x", moved), group("y", made)];
  const calendar = [placed("1", "block", span(28, "09:00", "10:00")), placed("2", "block", span(28, "16:00", "17:00")), placed("Toán", "event", span(29, "07:00", "08:00"))];
  const titles = (pieces: { block: { title: string; state: string } }[]) => pieces.map(({ block }) => `${block.title}:${block.state}`);

  it("hiện những ngày có thay đổi, giờ học không tính vào số phút", () => {
    const [mon, tue] = compareDays(view(groups, {}, calendar), new Set(["x", "y"]));
    expect([mon!.date, tue!.date]).toEqual(["2026-12-28", "2026-12-29"]);
    expect(titles(mon!.before)).toEqual(["Bài a:moved", "Mục 2:same"]);
    expect(titles(mon!.after)).toEqual(["Bài b:new", "Mục 2:same"]);
    expect(titles(tue!.after)).toEqual(["Mục Toán:fixed", "Bài a:moved"]);
    expect([mon!.beforeMin, mon!.afterMin, tue!.beforeMin, tue!.afterMin]).toEqual([120, 120, 0, 90]);
  });
  it("bỏ chọn một nhóm thì phần sau giữ nguyên chỗ cũ, và ngày vẫn còn đó", () => {
    const days = compareDays(view(groups, {}, calendar), new Set(["y"]));
    expect(days).toHaveLength(2);
    expect(titles(days[0]!.after)).toEqual(["Bài a:same", "Bài b:new", "Mục 2:same"]);
    expect(days[1]!.afterMin).toBe(0);
  });
});

describe("hoàn tác", () => {
  const kept = [{ blockId: "1", itemId: "a", title: "Bài a", reason: "TAKEN" as const }];
  it("nói số thay đổi và phiên nào phải giữ", () => {
    expect(undoText({ id: "p", state: "undone", undone: 2, kept: [] })).toEqual({ title: "Đã hoàn tác 2 thay đổi", description: undefined });
    expect(undoText({ id: "p", state: "applied", undone: 0, kept }).title).toBe("Chưa hoàn tác được thay đổi nào");
    expect(keptText(kept[0]!)).toBe("“Bài a”: giờ cũ đã có việc khác");
  });
});

describe("cảnh báo", () => {
  const none = { clashes: [], overloadedDays: [], atRisk: [], items: {}, usesDefaultHours: false } as WarningsDTO;
  it("không có gì thì không có dòng nào", () => expect(warningLines(none, viewer, 1)).toEqual([]));
  it("mỗi loại một dòng, nút xử lý đúng mục được nêu", () => {
    const lines = warningLines({ ...none, items: { a: item("a", { dueAt: vn(30, "17:00") }) },
      clashes: [{ blockId: "1", itemId: "a", with: "fixed", ...span(28, "09:00", "09:30") }, { blockId: "2", itemId: "a", with: "fixed", ...span(29, "09:00", "09:30") }] as WarningsDTO["clashes"],
      overloadedDays: [{ date: "2027-01-06", minutes: 300, capMin: 240 }], atRisk: [{ itemId: "a", missingMin: 45 }] }, viewer, 1);
    expect(lines.map(({ key }) => key)).toEqual(["clash", "overload", "risk"]);
    expect(lines[0]!.detail).toBe("“Bài a” trùng với lịch cố định lúc 09:00, hôm nay. Còn 1 chỗ trùng khác.");
    expect(lines[0]!.request).toEqual({ trigger: "optimize_today" });
    expect(lines[1]!.request).toEqual({ trigger: "optimize_range", from: "2027-01-04", to: "2027-01-10" });
    expect(lines[2]!.request).toEqual({ trigger: "prioritize_task", target: "asap", taskId: "a" });
  });
  it("tuần đã qua hẳn thì không cân bằng được", () => {
    expect(canBalance("2026-12-27", viewer.today)).toBe(false);
    expect(canBalance("2027-01-03", viewer.today)).toBe(true);
  });
});
