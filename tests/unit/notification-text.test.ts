import { describe, expect, it } from "vitest";
import { NOTIFICATION_KINDS } from "@/modules/notifications/service";
import { notificationText } from "@/modules/notifications/text";

const text = (kind: string, data = {}, hubId: string | null = "h1") =>
  notificationText({ kind: kind as (typeof NOTIFICATION_KINDS)[number], hubId, data: { hubName: "Đồ án", ...data } });

describe("nội dung thông báo", () => {
  it("nói ai, việc gì và mở đúng tab", () => {
    expect(text("member_joined", { personName: "Chi" })).toEqual({ text: "Chi đã vào nhóm “Đồ án”.", href: "/hubs/h1?tab=members" });
    expect(text("vote_opened", { action: "remove_member", personName: "Bình" }))
      .toEqual({ text: "Biểu quyết mới: đưa Bình ra khỏi nhóm “Đồ án”.", href: "/hubs/h1?tab=votes" });
    expect(text("vote_closed", { action: "delete_hub", state: "rejected" }).text).toBe("Biểu quyết xóa nhóm “Đồ án” không thông qua.");
  });

  it("không còn quyền thì chỉ còn tên nhóm và không có link tới nhóm", () => {
    for (const kind of NOTIFICATION_KINDS) {
      const { text: shown, href } = text(kind, {}, null);
      expect(shown).toContain("“Đồ án”");
      expect(shown).not.toContain("undefined");
      expect([null, "/hubs"]).toContain(href);
    }
  });

  it("biểu quyết khôi phục nói rõ việc và mở thẳng biểu quyết", () => {
    expect(text("vote_opened", { action: "restore_hub" })).toEqual({ text: "Biểu quyết mới: khôi phục nhóm “Đồ án”.", href: "/hubs/h1?tab=votes" });
  });

  it("loại chưa biết vẫn có câu chung", () => expect(text("something_new").text).toBe("Nhóm “Đồ án” có thay đổi."));
});
