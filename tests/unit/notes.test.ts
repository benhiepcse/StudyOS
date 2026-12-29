import { describe, expect, test } from "vitest";
import { bodyOf, cleanBody, EMPTY_BODY, groupNotes, isBlank, linesOf, type NoteNode, summary } from "@/modules/notes/domain";

const text = (value: string, ...marks: string[]) => ({ type: "text", text: value, ...(marks.length && { marks: marks.map((type) => ({ type })) }) });
const p = (...content: object[]) => ({ type: "paragraph", ...(content.length && { content }) });
const doc = (...content: object[]) => ({ type: "doc", content });
const item = (type: string, ...content: object[]) => ({ type, content });

describe("cleanBody", () => {
  test("giữ nguyên mọi kiểu chữ và danh sách mà trình soạn thảo có", () => {
    const body = doc(
      { type: "heading", attrs: { level: 1 }, content: [text("Đại số")] }, { type: "heading", attrs: { level: 2 } },
      p(text("a", "bold", "italic", "strike"), { type: "hardBreak" }, text("b")), p(),
      item("bulletList", item("listItem", p(text("x")), item("bulletList", item("listItem", p())))),
      { type: "orderedList", attrs: { start: 3 }, content: [item("listItem", p())] },
      item("taskList", { type: "taskItem", attrs: { checked: true }, content: [p(text("xong"))] }));
    expect(cleanBody(body)).toEqual(body);
  });

  test("bỏ thuộc tính lạ; từ chối nút lạ, sai chỗ, và lồng quá sâu", () => {
    expect(cleanBody(doc({ type: "paragraph", attrs: { style: "x", onclick: "y" }, evil: 1 }))).toEqual(doc(p()));
    const wrong = [null, "x", {}, p(), doc(), doc(text("x")), doc({ type: "image", attrs: { src: "http://x" } }), doc(p(p())), doc(item("bulletList", p())),
      doc(item("bulletList")), doc(item("bulletList", item("listItem", item("bulletList", item("listItem", p()))))), doc(p(text(""))), doc(p(text("x", "link"))),
      { type: "doc", content: "x" }, doc({ type: "constructor" }), doc({ type: "__proto__" })];
    for (const body of wrong) expect(cleanBody(body), JSON.stringify(body)).toBeNull();
    let deep: object = item("bulletList", item("listItem", p()));
    for (let i = 0; i < 5000; i++) deep = item("bulletList", item("listItem", p(), deep));
    expect(cleanBody(doc(deep))).toBeNull();
  });
});

test("tên là dòng có chữ đầu tiên, xem trước là phần còn lại, tìm được không dấu", () => {
  expect(summary(doc(p(), p(text("  Đại   "), text("số ", "bold")), p(text("a"), { type: "hardBreak" }, text("b"))) as NoteNode)).toEqual({ title: "Đại số", preview: "a b", searchText: "dai so a b" });
  const long = summary(bodyOf(`${"ấ".repeat(300)}\n${"😀".repeat(300)}`));
  expect([[...long.title].length, [...long.preview].length, long.title.at(-1)]).toEqual([200, 200, "…"]);
  expect(summary(EMPTY_BODY)).toEqual({ title: "", preview: "", searchText: "" });
});

test("chữ thường thành ghi chú, và ghi chú trống", () => {
  expect(linesOf(bodyOf(" Mua đồ \r\n\nsữa "))).toEqual(["Mua đồ", "", "sữa"]);
  expect(cleanBody(bodyOf("x\n\ny"))).toEqual(bodyOf("x\n\ny"));
  expect([isBlank(EMPTY_BODY), isBlank(bodyOf(" ")), isBlank(bodyOf("a"))]).toEqual([true, true, false]);
});

test("nhóm theo ngày sửa, đã ghim đứng riêng", () => {
  const note = (date: string, pinned = false) => ({ pinned, editedAt: date });
  const notes = [note("2025-01-01", true), note("2026-03-20"), note("2026-03-19"), note("2026-03-13"), note("2026-03-12"), note("2026-02-18"), note("2026-02-17"), note("2026-01-01"), note("2025-12-31")];
  expect(groupNotes(notes, "2026-03-20", (date) => date).map(({ name, notes }) => [name, notes.length])).toEqual([
    ["Đã ghim", 1], ["Hôm nay", 1], ["Hôm qua", 1], ["7 ngày trước", 1], ["30 ngày trước", 2], ["Tháng 2", 1], ["Tháng 1", 1], ["Tháng 12, 2025", 1]]);
});
