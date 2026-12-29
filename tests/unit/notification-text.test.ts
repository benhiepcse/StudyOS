import { describe, expect, it } from "vitest";
import { NOTIFICATION_KINDS } from "@/modules/notifications/service";
import { notificationText } from "@/modules/notifications/text";

const VIEWER = { timezone: "Asia/Ho_Chi_Minh", now: Date.parse("2026-12-24T17:30:00Z") }; // 00:30 ngày 25/12
const text = (kind: string, data = {}, hubId: string | null = "h1") =>
  notificationText({ kind: kind as (typeof NOTIFICATION_KINDS)[number], hubId, data: { hubName: "Đồ án", ...data } }, VIEWER);

describe("nội dung thông báo", () => {
  it("nói ai, việc gì và mở đúng tab", () => {
    expect(text("member_joined", { personName: "Chi" })).toEqual({ text: "Chi đã vào nhóm “Đồ án”.", href: "/hubs/h1?tab=members" });
    expect(text("vote_opened", { action: "remove_member", personName: "Bình" }))
      .toEqual({ text: "Biểu quyết mới: đưa Bình ra khỏi nhóm “Đồ án”.", href: "/hubs/h1?tab=votes" });
    expect(text("vote_closed", { action: "delete_hub", state: "rejected" }).text).toBe("Biểu quyết xóa nhóm “Đồ án” không thông qua.");
  });

  it("không còn quyền thì chỉ còn tên nhóm và không có link tới nhóm", () => {
    for (const kind of NOTIFICATION_KINDS) {
      if (kind === "exam_soon" || kind === "day_end") continue; // luôn là việc của riêng mình
      const { text: shown, href } = text(kind, {}, null);
      expect(shown).toContain("“Đồ án”");
      expect(shown).not.toContain("undefined");
      expect([null, "/hubs"]).toContain(href);
    }
  });

  it("biểu quyết khôi phục nói rõ việc và mở thẳng biểu quyết", () => {
    expect(text("vote_opened", { action: "restore_hub" })).toEqual({ text: "Biểu quyết mới: khôi phục nhóm “Đồ án”.", href: "/hubs/h1?tab=votes" });
  });

  it("lời nhắc nói việc gì và lúc nào theo múi giờ hồ sơ, tính theo ngày đang xem", () => {
    const own = (kind: string, dueAt: string) => notificationText({ kind: kind as never, hubId: null, data: { title: "Bài 1", dueAt, taskId: "t1" } }, VIEWER);
    expect(own("task_due_soon", "2026-12-25T16:59:00Z")).toEqual({ text: "Sắp tới hạn: “Bài 1”, hạn lúc 23:59, hôm nay.", href: "/tasks" });
    expect(own("exam_soon", "2026-12-26T01:00:00Z")).toEqual({ text: "Sắp thi “Bài 1” lúc 08:00, ngày mai.", href: "/exams" });
    expect(own("session_soon", "2026-12-24T18:00:00Z")).toEqual({ text: "Sắp tới giờ học “Bài 1” lúc 01:00, hôm nay.", href: "/today" });
    const data = { title: "Slide", dueAt: "2026-12-28T03:00:00Z", taskId: "t1" };
    expect(text("task_due_soon", data)).toEqual({ text: "Sắp tới hạn: “Slide” trong nhóm “Đồ án”, hạn lúc 10:00, T2, 28/12.", href: "/hubs/h1?tab=board&task=t1" });
    expect(text("meeting_soon", data)).toEqual({ text: "Sắp họp “Slide” lúc 10:00, T2, 28/12 trong nhóm “Đồ án”.", href: "/hubs/h1?tab=calendar" });
  });

  it("việc còn lại cuối ngày: số việc, và link mở thẳng bản xếp lại", () => {
    const { text: shown, href } = text("day_end", { day: "2026-12-24", count: 3 }, null);
    expect(shown).toMatch(/3 việc đến hạn chưa xong/);
    expect(href).toBe("/today?plan=overdue");
  });

  it("loại chưa biết vẫn có câu chung", () => expect(text("something_new").text).toBe("Nhóm “Đồ án” có thay đổi."));
});
