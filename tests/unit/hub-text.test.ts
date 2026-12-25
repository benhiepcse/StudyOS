import { describe, expect, it } from "vitest";
import { HUB_ACTIONS, type VoteDTO } from "@/modules/hubs/domain";
import { codeFrom } from "@/modules/hubs/invite-code";
import { activityText, agoText, timeLeft, whenText } from "@/modules/hubs/text";
import { loadText, sprintLeft } from "@/modules/hub-tasks/overview-text";
import { majority, waitsForMe, yesDecides } from "@/modules/hubs/votes";

const NOW = Date.parse("2026-12-24T05:00:00Z"); // 12:00 ở Việt Nam
const later = (minutes: number) => new Date(NOW + minutes * 60_000 + 500).toISOString();
const row = (action: string, diff: Record<string, unknown> = {}, more = {}) =>
  activityText({ action, diff, actor: { id: "a", name: "Bình" }, resourceName: null, ...more }, "me");

describe("mã mời", () => {
  const code = "abcdefghijklmnopqrstuvwxyz";
  it.each([code, ` ${code.toUpperCase()} `, `https://studyos.vn/join/${code}`, `Vào nhóm nhé: http://localhost:3000/join/${code}?x=1`, `Link: https://studyos.vn/join/${code} nhé mọi người`, `https://studyos.vn/join/${code}.`, `${code.slice(0, 13)}-${code.slice(13)}`])("đọc được %s", (text) => {
    expect(codeFrom(text)).toBe(code);
  });
  it.each(["", "abc", `${code}a`, "https://studyos.vn/join/", code.replace("a", "1")])("từ chối %s", (text) => {
    expect(codeFrom(text)).toBeNull();
  });
});

describe("tổng quan", () => {
  it.each([["2026-12-29", "Còn 5 ngày", false], ["2026-12-24", "Ngày cuối", false], ["2026-12-22", "Quá 2 ngày", true]])("Sprint kết thúc %s", (endOn, text, late) => {
    expect(sprintLeft(endOn, "2026-12-24")).toEqual({ text, late });
  });
  it("người chưa nhận task không hiện 0/0", () => {
    expect(loadText(0, 0)).toBe("Chưa nhận task");
    expect(loadText(1, 3)).toBe("1/3 task");
  });
});

describe("thời gian", () => {
  it.each([[0, "chưa đầy 1 phút"], [59, "59 phút"], [60, "1 giờ"], [185, "3 giờ 5 phút"], [1440, "1 ngày"], [4319, "2 ngày 23 giờ"], [-5, "chưa đầy 1 phút"]])("còn %i phút", (minutes, text) => {
    expect(timeLeft(later(minutes), NOW)).toBe(text);
  });
  it.each([[-3, "Vừa nãy"], [0, "Vừa nãy"], [5, "5 phút trước"], [119, "1 giờ trước"], [1440, "1 ngày trước"], [10079, "6 ngày trước"], [10080, "12:00 T5, 17/12"]])("đã %i phút", (minutes, text) => {
    expect(agoText(new Date(NOW - minutes * 60_000).toISOString(), "Asia/Ho_Chi_Minh", NOW)).toBe(text);
  });
  it("theo múi giờ của hồ sơ", () => {
    expect(whenText("2026-12-24T17:30:00Z", "Asia/Ho_Chi_Minh", NOW)).toBe("00:30 ngày mai");
    expect(whenText("2026-12-31T02:00:00Z", "Asia/Ho_Chi_Minh", NOW)).toBe("09:00 T5, 31/12");
  });
});

describe("nhật ký", () => {
  it("sửa thông tin có giá trị cũ và mới", () => {
    expect(row("hub_edited", { name: { from: "Cũ", to: "Mới" }, description: { from: null, to: "Đồ án" }, color: { from: "hub", to: "exams" } })).toEqual({
      text: "Bình đã sửa thông tin nhóm.",
      changes: [{ label: "Tên", from: "“Cũ”", to: "“Mới”" }, { label: "Mô tả", from: "(trống)", to: "“Đồ án”" }, { label: "Màu", from: "Tím hồng", to: "Đỏ" }],
    });
  });
  it("phiếu đầu tiên và lần đổi phiếu", () => {
    const vote = { action: "remove_member" };
    expect(row("ballot_cast", { ...vote, choice: { from: null, to: "yes" } }, { resourceName: "Chi" }).text).toBe("Bình đã bỏ phiếu Đồng ý cho “Đưa Chi ra khỏi nhóm”.");
    expect(row("ballot_cast", { ...vote, choice: { from: "yes", to: "no" } }, { resourceName: "Chi" }).changes).toEqual([{ label: "Phiếu", from: "Đồng ý", to: "Không đồng ý" }]);
  });
  it("kết quả biểu quyết không gán cho người bỏ phiếu cuối", () => {
    for (const action of ["member_removed", "member_readmitted", "vote_closed", "hub_restored"]) expect(row(action, { action: "delete_hub", state: "passed" }).text).not.toContain("Bình");
    expect(row("hub_deleted", { reason: "vote" }).text).not.toContain("Bình");
  });
  it("mọi hành động đã biết có câu riêng, hành động lạ có câu chung, và dữ liệu lạ không làm hỏng trang", () => {
    const neutral = row("something_new").text;
    expect(neutral).toBe("Bình đã thực hiện một thay đổi trong nhóm.");
    expect(row("something_new", {}, { actor: null }).text).toBe("Có một thay đổi trong nhóm.");
    for (const action of HUB_ACTIONS) expect(row(action).text).not.toBe(neutral);
    expect(row("hub_edited", { name: "?", other: 1 }).changes).toHaveLength(2);
    expect(row("member_joined", {}, { actor: { id: "me", name: "Bình" } }).text).toBe("Bạn đã vào nhóm.");
  });
});

describe("biểu quyết", () => {
  const vote = (choices: (string | null | "voided")[], needed: number, more: Partial<VoteDTO> = {}) => ({
    state: "open", closesAt: later(60), needed, myChoice: null, cannotVote: null,
    ballots: choices.map((choice, i) => ({ userId: `${i}`, name: `${i}`, choice: choice === "voided" ? "yes" : choice, voided: choice === "voided" })), ...more,
  }) as VoteDTO;
  it("cần quá nửa, như bảng ví dụ của PRD 6.1", () => {
    expect([1, 2, 4, 5].map(majority)).toEqual([1, 2, 3, 3]);
  });
  it("biết khi nào phiếu đồng ý của tôi là phiếu quyết định; phiếu của người đã rời không tính", () => {
    expect(yesDecides(vote(["yes", "yes", null, null], 3))).toBe(true);
    expect(yesDecides(vote(["yes", null, null, null], 3))).toBe(false);
    expect(yesDecides(vote(["yes", "voided", null, null], 2))).toBe(true);
    expect(yesDecides(vote(["yes", "yes", null, null], 3, { myChoice: "yes" }))).toBe(false);
  });
  it("quá giờ là hết, và chỉ biểu quyết tôi còn bỏ phiếu được mới chờ tôi", () => {
    expect(waitsForMe(vote([null], 1), NOW)).toBe(true);
    expect(waitsForMe(vote([null], 1, { closesAt: later(-1) }), NOW)).toBe(false);
    expect(waitsForMe(vote([null], 1, { cannotVote: "target" }), NOW)).toBe(false);
    expect(waitsForMe(vote(["yes"], 1, { myChoice: "yes" }), NOW)).toBe(false);
  });
});
