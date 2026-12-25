import { describe, expect, it } from "vitest";
import { fullUrl, hostOf, linkProblems, ownHistory } from "@/modules/hub-tasks/links";
import type { ActivityDTO } from "@/modules/hubs/domain";
import { activityText } from "@/modules/hubs/text";

describe("link của task", () => {
  it("thêm https:// khi thiếu, và giữ nguyên giao thức khác", () => {
    expect(["drive.google.com/a", " https://a.vn ", "HTTP://a.vn", "maychu:3000/x", "a.vn:8080", "javascript:alert(1)", "data:text/html,x", " "].map(fullUrl)).toEqual([
      "https://drive.google.com/a", "https://a.vn", "HTTP://a.vn", "https://maychu:3000/x", "https://a.vn:8080", "javascript:alert(1)", "data:text/html,x", "",
    ]);
  });
  it("chỉ nhận http và https, và cần có tên", () => {
    const url = (text: string) => linkProblems({ url: text, title: "x" }).url;
    expect(["https://a.vn", "a.vn/b?c", "http://a.vn"].map(url)).toEqual([undefined, undefined, undefined]);
    for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "ftp://a.vn", "file:///c:/x", "hai chữ", "https://"]) expect(url(bad), bad).toBeTruthy();
    expect(linkProblems({ url: "a.vn", title: "  " }).title).toBeTruthy();
  });
  it("tên miền là nơi link thật sự dẫn tới", () => {
    expect(["https://drive.google.com/file/1", "https://google.com@evil.example/x", "https://google.com.evil.example", "https://gооgle.com", "http://a.vn:8080/", "hỏng"].map(hostOf))
      .toEqual(["drive.google.com", "evil.example", "google.com.evil.example", "xn--ggle-55da.com", "a.vn:8080", "hỏng"]);
  });
});

it("lịch sử trong task: không lặp bình luận, không nhắc lại tên task", () => {
  const line = (id: number, action: string, diff: Record<string, unknown>): ActivityDTO => ({ id, action, diff, actor: { id: "an", name: "An" }, resourceType: "task", resourceId: "t", resourceName: null, createdAt: "" });
  const history = ownHistory([line(3, "comment_added", { label: "ERD" }), line(2, "item_added", { label: "ERD", item: "Vẽ bảng" }), line(1, "task_edited", { label: "ERD", points: { from: 1, to: 2 } })]);
  expect(history.map((one) => activityText(one, "bình"))).toEqual([
    { text: "An đã thêm việc nhỏ “Vẽ bảng” vào task.", changes: [] },
    { text: "An đã sửa task.", changes: [{ label: "Điểm", from: "1", to: "2" }] },
  ]);
});
