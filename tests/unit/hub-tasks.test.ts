import { describe, expect, it } from "vitest";
import { commentInput, hubChecklistPatch, hubTaskPatch, milestonePatch, moveInput, newHubTaskInput, newLinkInput, newSprintInput, sprintPatch } from "@/modules/hub-tasks/schema";
import { activityText } from "@/modules/hubs/text";
import { notificationText } from "@/modules/notifications/text";

const X = "11111111-1111-4111-8111-111111111111";
const row = (action: string, diff: Record<string, unknown> = {}) =>
  activityText({ action, diff, actor: { id: "a", name: "Bình" }, resourceName: null }, "me");

describe("đầu vào", () => {
  it("lệnh di chuyển phân biệt vắng và null", () => {
    expect(moveInput.parse({ before: null })).toEqual({ before: null });
    expect(moveInput.parse({ sprintId: null })).toEqual({ sprintId: null });
    expect(moveInput.safeParse({}).success).toBe(false);
    expect(moveInput.safeParse({ status: "blocked" }).success).toBe(false);
  });
  it("người làm mặc định không phải người chính; mã viết hoa vẫn là cùng một người", () => {
    const id = "abcdefab-1111-4111-8111-111111111111";
    expect(newHubTaskInput.parse({ title: "x", assignees: [{ userId: X }] }).assignees).toEqual([{ userId: X, isPrimary: false }]);
    expect(newHubTaskInput.safeParse({ title: "x", assignees: [{ userId: id }, { userId: id.toUpperCase() }] }).success).toBe(false);
  });
  it("lệnh sửa không nhận trạng thái và Sprint, và không được rỗng", () => {
    for (const body of [{}, { status: "done" }, { sprintId: X }]) expect(hubTaskPatch.safeParse(body).success).toBe(false);
    expect(hubTaskPatch.parse({ blockedReason: "  " })).toEqual({ blockedReason: null });
  });
  it("Sprint dài tối đa một năm", () => {
    const sprint = (startOn: string, endOn: string) => newSprintInput.safeParse({ name: "S", startOn, endOn }).success;
    expect([sprint("2027-01-04", "2027-01-04"), sprint("2027-01-04", "2028-01-04"), sprint("2028-02-29", "2029-02-28")]).toEqual([true, true, true]);
    expect([sprint("2027-01-04", "2027-01-03"), sprint("2027-01-04", "2028-01-05"), sprint("2028-02-29", "2029-03-01")]).toEqual([false, false, false]);
    expect(sprintPatch.safeParse({ endOn: "2027-01-01" }).success).toBe(true);
  });
});

describe("đầu vào của Đợt 8B", () => {
  it("link chỉ nhận http và https, và lưu đúng thứ trình duyệt sẽ mở", () => {
    const url = (value: string) => newLinkInput.safeParse({ url: value, title: "x" }).data?.url;
    expect(url(" HTTPS://Drive.Google.com ")).toBe("https://drive.google.com/");
    expect(url("ht\ntps://a.vn/b")).toBe("https://a.vn/b");
    for (const bad of ["javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "blob:https://a.vn/1", "a.vn", ""]) expect(url(bad), bad).toBeUndefined();
  });
  it("lệnh sửa rỗng bị từ chối; `before: null` là một thay đổi", () => {
    for (const schema of [hubChecklistPatch, milestonePatch]) expect(schema.safeParse({}).success).toBe(false);
    expect(hubChecklistPatch.parse({ before: null })).toEqual({ before: null });
    expect(commentInput.parse({ body: " hai\ndòng " })).toEqual({ body: "hai\ndòng" });
  });
});

describe("câu chữ", () => {
  it("nhật ký của việc nhỏ, nhãn, mốc và người rời", () => {
    expect(row("item_edited", { label: "ERD", item: "Vẽ", done: { from: false, to: true } })).toEqual({
      text: "Bình đã sửa việc nhỏ “Vẽ” của task “ERD”.", changes: [{ label: "Trạng thái", from: "Chưa xong", to: "Đã xong" }],
    });
    expect(row("task_labeled", { label: "ERD", added: ["UI"], removed: ["API"] }).text).toBe("Bình đã đổi nhãn của task “ERD”. Thêm UI. Bỏ API.");
    expect(row("milestone_edited", { label: "Bảo vệ", dueOn: { from: "2027-01-04", to: "2027-01-05" } })).toEqual({
      text: "Bình đã sửa mốc “Bảo vệ”.", changes: [{ label: "Ngày", from: "04/01/2027", to: "05/01/2027" }],
    });
    expect(row("label_edited", { label: "UI", color: { from: "exams", to: "ai" } }).changes).toEqual([{ label: "Màu", from: "Đỏ", to: "Chàm" }]);
    expect(row("hub_edited", { icon: { from: null, to: "rocket" } }).changes).toEqual([{ label: "Biểu tượng", from: "(trống)", to: "Tên lửa" }]);
    const linked = (from: boolean, to: boolean) => row("meeting_edited", { label: "Họp", link: { from, to } }).changes;
    expect([linked(false, true), linked(true, false), linked(true, true)]).toEqual([
      [{ label: "Link", from: "Không có", to: "Có" }], [{ label: "Link", from: "Có", to: "Không có" }], [{ label: "Link", from: "Địa chỉ cũ", to: "Địa chỉ mới" }]]);
    expect(row("dependency_added", { label: "B", item: "A" }).text).toBe("Bình đã đặt task “B” chờ “A”.");
    expect(row("dependency_removed", { label: "B", item: "A" }).text).toBe("Bình đã bỏ việc task “B” phải chờ “A”.");
    expect(row("sprint_retro", { label: "S1" }).text).toBe("Bình đã ghi phần nhìn lại Sprint “S1”.");
    const gone = { action: "tasks_unassigned", actor: { id: "a", name: "Bình" }, resourceName: "Chi" };
    expect(activityText({ ...gone, diff: { tasks: ["ERD"], count: 3 } }, "me").text).toBe("Chi không còn làm “ERD” và 2 task khác. Cần giao lại.");
    expect(activityText({ ...gone, diff: {} }, "me").text).toBe("Chi không còn làm một số task. Cần giao lại.");
  });
  it("nhật ký nói tên task, giá trị cũ và mới", () => {
    expect(row("task_moved", { label: "ERD", status: { from: "todo", to: "done" }, sprint: { from: "S1", to: null } })).toEqual({
      text: "Bình đã chuyển task “ERD”.",
      changes: [{ label: "Trạng thái", from: "Cần làm", to: "Xong" }, { label: "Sprint", from: "“S1”", to: "Backlog" }],
    });
    expect(row("task_assigned", { label: "ERD", added: ["Chi", "Em"], removed: ["An"], primary: { from: "An", to: "Chi" } })).toEqual({
      text: "Bình đã đổi người làm task “ERD”. Giao cho Chi, Em. Bỏ An.", changes: [{ label: "Người chính", from: "An", to: "Chi" }],
    });
    expect(row("task_edited", { label: "ERD", dueAt: { from: null, to: "2027-01-10T16:59:00+00:00" }, priority: { from: "low", to: "high" }, part: { from: false, to: true } }).changes).toEqual([
      { label: "Hạn", from: "(trống)", to: "23:59 10/01/2027" }, { label: "Ưu tiên", from: "Thấp", to: "Cao" },
      { label: "Phần của mình", from: "Chưa xong", to: "Đã xong" },
    ]);
    expect(row("sprint_completed", { label: "S1", total: 4, done: 3, movedTo: "S2" }).text).toBe("Bình đã kết thúc Sprint “S1”: xong 3/4 task, việc chưa xong sang “S2”.");
    expect(row("sprint_edited", { label: "S1", startOn: { from: "2027-01-04", to: "2027-01-05" } }).changes).toEqual([{ label: "Bắt đầu", from: "04/01/2027", to: "05/01/2027" }]);
  });
  it("thông báo mở đúng nhóm; thiếu dữ liệu vẫn có câu", () => {
    const text = (kind: string, data = {}) => notificationText({ kind: kind as never, hubId: "h1", data: { hubName: "Đồ án", ...data } }, { timezone: "UTC", now: 0 });
    expect(text("task_assigned", { title: "ERD", personName: "Bình" })).toEqual({ text: "Bình đã giao cho bạn “ERD” trong nhóm “Đồ án”.", href: "/hubs/h1?tab=board" });
    expect(text("task_due_changed", { title: "ERD", personName: "Bình" }).text).toBe("Bình đã đổi hạn của “ERD” trong nhóm “Đồ án”.");
    expect(text("task_commented", { title: "ERD", personName: "Bình" })).toEqual({ text: "Bình đã bình luận về “ERD” trong nhóm “Đồ án”.", href: "/hubs/h1?tab=board" });
    expect(text("task_assigned").text).not.toContain("undefined");
  });
});
