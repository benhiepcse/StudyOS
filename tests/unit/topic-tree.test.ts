import { describe, expect, it } from "vitest";
import { blocks, parseOutline } from "@/modules/academic/outline";
import { brokenEdges, findLoop, inOrder, lessonEdges, lessonsOf, moveTopic, progressOf, spotAt, spotOf, subtree, withMoves } from "@/modules/academic/tree";

type T = { id: string; parentId: string | null; position: number; needs: string[]; task: null | { id: string; title: string; status: "todo" | "completed"; version: number } };
const node = (id: string, parentId: string | null, position: number, needs: string[] = [], done?: boolean): T =>
  ({ id, parentId, position, needs, task: done === undefined ? null : { id: `t-${id}`, title: id, status: done ? "completed" : "todo", version: 1 } });
/** A(a1, a2(x, y)), B(b1), C */
const tree = () => [node("C", null, 2), node("A", null, 0), node("a2", "A", 1), node("a1", "A", 0, [], true), node("y", "a2", 1), node("x", "a2", 0, [], true), node("B", null, 1), node("b1", "B", 0, [], false)];
const names = (list: { id: string }[]) => list.map(({ id }) => id).join(" ");

describe("cây nội dung", () => {
  it("xếp theo thứ tự đọc, có cấp và biết đâu là bài", () => {
    const list = inOrder(tree());
    expect(names(list)).toBe("A a1 a2 x y B b1 C");
    expect(list.map(({ level }) => level)).toEqual([0, 1, 1, 2, 2, 0, 1, 0]);
    expect(names(lessonsOf(tree(), "A"))).toBe("a1 x y");
    expect(names(lessonsOf(tree(), "C"))).toBe("C");
    expect(names(subtree(tree(), "C"))).toBe("C");
    expect(subtree(tree(), "không có")).toEqual([]);
  });

  it("tiến độ của chương đếm từ các bài", () => {
    const progress = progressOf(tree());
    expect(progress.get("A")).toEqual({ done: 2, total: 3 });
    expect(progress.get("a2")).toEqual({ done: 1, total: 2 });
    expect(progress.get("B")).toEqual({ done: 0, total: 1 });
    expect(progress.get("C")).toEqual({ done: 0, total: 1 });
  });

  it("điều kiện của chương áp dụng cho mọi bài bên trong", () => {
    const topics = tree().map((topic) => (topic.id === "B" ? { ...topic, needs: ["a2"] } : topic));
    expect(lessonEdges(topics)).toEqual([{ after: "b1", before: "x" }, { after: "b1", before: "y" }]);
  });

  it("tìm ra vòng, kể cả qua chương", () => {
    const with_ = (needs: Record<string, string[]>) => tree().map((topic) => ({ ...topic, needs: needs[topic.id] ?? [] }));
    expect(findLoop(lessonEdges(with_({ B: ["A"], C: ["B"] })))).toBeNull();
    expect(findLoop(lessonEdges(with_({ b1: ["x"], x: ["C"], C: ["B"] })))).toEqual(["C", "b1", "x", "C"]);
  });

  it("chuyển chỗ: đánh lại thứ tự ở cả nơi cũ và nơi mới", () => {
    const moved = moveTopic(tree(), "a1", "B", 0) as T[];
    expect(names(inOrder(moved))).toBe("A a2 x y B a1 b1 C");
    expect(moved.find(({ id }) => id === "a2")!.position).toBe(0);
    expect(names(inOrder(moveTopic(tree(), "C", null, 0) as T[]))).toBe("C A a1 a2 x y B b1");
    expect(names(inOrder(moveTopic(tree(), "A", null, 1) as T[]))).toBe("B b1 A a1 a2 x y C");
  });

  it("từ chối khi quá sâu, khi vào trong chính nó, và khi phạm điều kiện học trước", () => {
    expect(moveTopic(tree(), "A", "B", 0)).toEqual({ reason: "deep" });
    expect(moveTopic(tree(), "A", "a2", 0)).toEqual({ reason: "inside" });
    expect(moveTopic(tree(), "A", "không có", 0)).toEqual({ reason: "missing" });
    const topics = tree().map((topic) => (topic.id === "b1" ? { ...topic, needs: ["x"] } : topic));
    expect(moveTopic(topics, "B", null, 0)).toEqual({ reason: "order", edge: { after: "b1", before: "x" } });
    // Cây đã sai sẵn thì vẫn sắp được phần khác.
    const wrong = tree().map((topic) => (topic.id === "a1" ? { ...topic, needs: ["C"] } : topic));
    expect(brokenEdges(wrong)).toHaveLength(1);
    expect(names(inOrder(moveTopic(wrong, "B", null, 0) as T[]))).toBe("B b1 A a1 a2 x y C");
  });
});

it("chỗ thả theo vị trí của con trỏ trên dòng", () => {
  const at = (id: string, target: string, zone: "before" | "inside" | "after", open = true) => spotAt(tree(), id, target, zone, () => open);
  expect(at("C", "A", "before")).toEqual({ parentId: null, index: 0 });
  expect(at("C", "A", "after")).toEqual({ parentId: "A", index: 0 }); // chương đang mở
  expect(at("C", "A", "after", false)).toEqual({ parentId: null, index: 1 });
  expect(at("C", "b1", "inside")).toEqual({ parentId: "b1", index: 0 });
  expect(at("a1", "a2", "before")).toEqual({ parentId: "A", index: 0 }); // vẫn chỗ cũ
  expect(at("A", "x", "before")).toBeNull();
  expect(spotOf(tree(), "a2")).toEqual({ parentId: "A", index: 1 });
});

describe("dán danh sách", () => {
  const shape = (text: string, levels?: number, room?: number) => parseOutline(text, levels, room).items.map(({ level, name }) => `${level} ${name}`);
  it.each<[string, string, string[]]>([
    ["thụt dòng bằng dấu cách", "Giới hạn\n  Định nghĩa\n  Tính chất\nĐạo hàm", ["0 Giới hạn", "1 Định nghĩa", "1 Tính chất", "0 Đạo hàm"]],
    ["thụt dòng bằng tab, ba cấp", "A\n\tB\n\t\tC\n\tD", ["0 A", "1 B", "2 C", "1 D"]],
    ["tab lẫn dấu cách", "A\n    B\n\tC", ["0 A", "1 B", "1 C"]],
    ["đánh số nhiều cấp", "1. Đồ thị\n1.1 Định nghĩa\n1.1.1 Bậc\n1.2. Đường đi\n2. Cây", ["0 Đồ thị", "1 Định nghĩa", "2 Bậc", "1 Đường đi", "0 Cây"]],
    ["chương và số con", "Chương 1: Giới hạn\n1.1 Dãy số\n1.2 Hàm số\nChương 2: Đạo hàm\n2.1 Quy tắc", ["0 Chương 1: Giới hạn", "1 Dãy số", "1 Hàm số", "0 Chương 2: Đạo hàm", "1 Quy tắc"]],
    ["chương và bài không thụt dòng", "CHƯƠNG 1\nBài 1: Tập hợp\nBài 2\nCHƯƠNG 2\nBài 3", ["0 CHƯƠNG 1", "1 Bài 1: Tập hợp", "1 Bài 2", "0 CHƯƠNG 2", "1 Bài 3"]],
    ["chương, mục, bài", "Phần 1\nMục 1\nBài 1\nMục 2", ["0 Phần 1", "1 Mục 1", "2 Bài 1", "1 Mục 2"]],
    ["gạch đầu dòng dưới một tên", "Ôn tập\n- Đề 1\n• Đề 2\nThi thử", ["0 Ôn tập", "1 Đề 1", "1 Đề 2", "0 Thi thử"]],
    ["chỉ gạch đầu dòng, có ô đánh dấu", "- [ ] Một\n- [x] Hai", ["0 Một", "0 Hai"]],
    ["dòng trống, dòng chỉ có số, khoảng trắng thừa", "\n\n1.\n  \nMột   hai \r\n\r\nBa", ["0 Một hai", "0 Ba"]],
    ["dòng đầu thụt sâu hơn", "    A\nB\n  C", ["0 A", "0 B", "1 C"]],
    ["số là một phần của tên", "2 số nguyên tố\n3D cơ bản\n1.5 lần", ["0 2 số nguyên tố", "0 3D cơ bản", "1 lần"]],
    ["tiêu đề markdown", "# Chương 1\nA", ["0 Chương 1", "1 A"]],
  ])("%s", (_, text, expected) => expect(shape(text)).toEqual(expected));

  it("quá sâu thì đưa về cấp cuối và nhắc", () => {
    const { items, problems } = parseOutline("A\n B\n  C\n   D");
    expect(items.map(({ level }) => level)).toEqual([0, 1, 2, 2]);
    expect(problems).toEqual([{ kind: "deep", line: 4, name: "D" }]);
    expect(problems.some(blocks)).toBe(false);
    expect(shape("A\n B\n  C", 1)).toEqual(["0 A", "0 B", "0 C"]);
  });

  it("nhắc tên trùng cùng cấp, không nhắc tên trùng ở chương khác", () => {
    expect(parseOutline("A\n- Bài tập\nB\n- Bài tập\n- bài TẬP").problems).toEqual([{ kind: "twice", line: 5, name: "bài TẬP" }]);
  });

  it("chặn danh sách trống, tên quá dài và quá nhiều dòng", () => {
    expect(parseOutline(" \n-\n").problems.map(({ kind }) => kind)).toEqual(["empty"]);
    expect(parseOutline("x".repeat(121)).problems.map(({ kind }) => kind)).toEqual(["long"]);
    expect(parseOutline("a\nb\nc", 3, 2).problems).toEqual([{ kind: "many", line: 3, name: "c" }]);
  });
});

it("moves that wait for the server stay on top of a list that is loaded again", () => {
  const moves = [{ id: "C", spot: { parentId: null, index: 0 } }, { id: "C", spot: { parentId: null, index: 1 } }];
  const wanted = "A a1 a2 x y C B b1";
  expect(names(inOrder(withMoves(tree(), moves)))).toBe(wanted);
  expect(names(inOrder(withMoves(withMoves(tree(), moves.slice(0, 1)), moves)))).toBe(wanted); // the first one is already in it
  expect(withMoves(tree(), [{ id: "gone", spot: { parentId: null, index: 0 } }])).toEqual(tree());
});
