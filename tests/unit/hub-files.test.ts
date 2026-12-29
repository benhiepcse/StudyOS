import { expect, it } from "vitest";
import { cleanName, fileProblem, MAX_FILE, sizeText } from "@/modules/hub-tasks/files";
import { activityText } from "@/modules/hubs/text";
import { splitLinks } from "@/shared/links";

it("tên file: bỏ đường dẫn, ký tự ẩn và ký tự đảo chiều; giữ tiếng Việt và đuôi", () => {
  expect(["C:\\x\\Báo cáo.pdf", "../../a.docx", "x\u202Efdp.exe", " a\u0000b.zip ", "Ba\u0301o ca\u0301o.pdf"].map(cleanName)).toEqual(["Báo cáo.pdf", "a.docx", "xfdp.exe", "ab.zip", "Báo cáo.pdf"]);
  const long = cleanName(`${"đ".repeat(300)}.PPTX`);
  expect([long.length, long.slice(-5)]).toEqual([154 - 4, ".pptx"]);
});

it("báo ngay file sai loại, quá lớn hoặc rỗng", () => {
  const code = (name: string, size = 10) => fileProblem(name, size)?.code;
  expect(["a.PDF", "a.docx", "a.zip", "a.JPG"].map((name) => code(name))).toEqual([undefined, undefined, undefined, undefined]);
  expect(["a.exe", "a.html", "a.svg", "a.pdf.js", "a.docm", "pdf", "", "a.constructor"].map((name) => code(name))).toEqual(Array(8).fill("FILE_TYPE"));
  expect([code("a.pdf", MAX_FILE), code("a.pdf", MAX_FILE + 1), code("a.pdf", 0)]).toEqual([undefined, "FILE_TOO_LARGE", "FILE_INVALID"]);
});

it("dung lượng dễ đọc", () => {
  expect([1, 1024 * 340, 1024 * 1024 * 1.25, MAX_FILE].map(sizeText)).toEqual(["1 KB", "340 KB", "1,3 MB", "25 MB"]);
});

it("link trong chữ: nhận có và không có https, bỏ dấu câu, không nhận email hay giao thức khác", () => {
  const links = (text: string) => splitLinks(text).flatMap(({ href }) => href ?? []);
  expect(links("Repo: https://github.com/a/b. Xem (https://a.vn/x), và github.com/a/b/issues!")).toEqual(["https://github.com/a/b", "https://a.vn/x", "https://github.com/a/b/issues"]);
  expect(links("https://vi.wikipedia.org/wiki/A_(B)")).toEqual(["https://vi.wikipedia.org/wiki/A_(B)"]);
  expect(links("gửi an@github.com, javascript:alert(1), data:text/html,x, bản 2.0, v.v. và main.js")).toEqual([]);
  for (const text of ["", "không có gì", "a https://a.vn b\nhttps://b.vn", "https://"]) expect(splitLinks(text).map((one) => one.text).join("")).toBe(text);
});

it("nhật ký nói file vào nhóm hay vào task", () => {
  const say = (action: string, resourceType: string, diff: object) => activityText({ actor: { id: "a", name: "An" }, action, resourceType, resourceName: null, diff: { ...diff } }, "b").text;
  expect(say("file_added", "hub", { item: "a.pdf" })).toBe("An đã thêm file “a.pdf” vào nhóm.");
  expect(say("file_removed", "task", { item: "a.pdf", label: "ERD" })).toBe("An đã xóa file “a.pdf” khỏi task “ERD”.");
  expect(say("link_added", "hub", { item: "Repo" })).toBe("An đã thêm link “Repo” vào nhóm.");
});
