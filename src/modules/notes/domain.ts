import { plain } from "@/shared/text";
import { addDays } from "@/shared/time/local";

// Chạy ở cả server và trình duyệt. Nội dung là cây JSON của trình soạn thảo (Tiptap), không bao giờ là HTML.

export type Mark = { type: "bold" | "italic" | "strike" };
export type NoteNode = { type: string; attrs?: Record<string, unknown>; content?: NoteNode[]; text?: string; marks?: Mark[] };

export const MAX_NOTE_BYTES = 200_000, MAX_FOLDERS = 100, PAGE = 50, TRASH_DAYS = 30;

export type NoteRow = { id: string; folderId: string | null; title: string; preview: string; pinned: boolean; editedAt: string; deletedAt: string | null; version: number };
export type NoteDTO = NoteRow & { body: NoteNode };
export type FolderDTO = { id: string; name: string; count: number; version: number };
export type FoldersDTO = { folders: FolderDTO[]; all: number; trash: number };

const BLOCKS = ["paragraph", "heading", "bulletList", "orderedList", "taskList"], INLINE = ["text", "hardBreak"], MARKS = ["bold", "italic", "strike"];
/** Trong mỗi nút được có gì. Mọi thứ khác bị từ chối: trình soạn thảo mở phải cây sai thì chỉ thấy một trang trống. */
const INSIDE: Record<string, { of: string[]; first?: string; empty?: true }> = {
  doc: { of: BLOCKS },
  paragraph: { of: INLINE, empty: true },
  heading: { of: INLINE, empty: true },
  bulletList: { of: ["listItem"] },
  orderedList: { of: ["listItem"] },
  taskList: { of: ["taskItem"] },
  listItem: { of: BLOCKS, first: "paragraph" },
  taskItem: { of: BLOCKS, first: "paragraph" },
};
const MAX_DEPTH = 40; // khoảng 19 cấp danh sách lồng nhau

/** Dựng lại cây chỉ gồm những gì được phép có. Null khi có nút lạ hoặc sai chỗ; thuộc tính lạ thì bỏ. */
export function cleanBody(value: unknown): NoteNode | null {
  const node = clean(value, 0);
  return node?.type === "doc" ? node : null;
}

function clean(value: unknown, depth: number): NoteNode | null {
  if (typeof value !== "object" || value === null || depth > MAX_DEPTH) return null;
  const { type, attrs, content, text, marks } = value as Record<string, unknown>;
  if (type === "hardBreak") return { type };
  if (type === "text") {
    if (typeof text !== "string" || !text) return null;
    const own = Array.isArray(marks) ? MARKS.filter((mark) => marks.some((one) => one?.type === mark)).map((mark) => ({ type: mark }) as Mark) : [];
    if (Array.isArray(marks) && marks.some((one) => !MARKS.includes(one?.type))) return null;
    return { type, text: text.normalize(), ...(own.length && { marks: own }) };
  }
  if (typeof type !== "string" || !Object.hasOwn(INSIDE, type)) return null;
  const rule = INSIDE[type]!, children = content === undefined ? [] : content;
  if (!Array.isArray(children) || (!children.length && !rule.empty)) return null;
  const inner: NoteNode[] = [];
  for (const [i, child] of children.entries()) {
    const kept = clean(child, depth + 1);
    if (!kept || !rule.of.includes(kept.type) || (i === 0 && rule.first && kept.type !== rule.first)) return null;
    inner.push(kept);
  }
  const given = typeof attrs === "object" && attrs !== null ? (attrs as Record<string, unknown>) : {};
  const own = type === "heading" ? { level: given.level === 2 ? 2 : 1 }
    : type === "taskItem" ? { checked: given.checked === true }
    : type === "orderedList" ? { start: Number.isInteger(given.start) && (given.start as number) >= 0 && (given.start as number) < 1e6 ? given.start : 1 }
    : null;
  return { type, ...(own && { attrs: own }), ...(inner.length && { content: inner }) };
}

/** Mỗi đoạn một dòng. */
export function linesOf(node: NoteNode): string[] {
  if (node.type === "paragraph" || node.type === "heading") return (node.content ?? []).map((one) => one.text ?? "\n").join("").split("\n");
  return (node.content ?? []).flatMap(linesOf);
}

const cut = (text: string) => { const all = [...text]; return all.length > 200 ? `${all.slice(0, 199).join("")}…` : text; };

/** Những gì server lưu cạnh nội dung. Dòng có chữ đầu tiên là tên của ghi chú. */
export function summary(body: NoteNode) {
  const [title = "", ...rest] = linesOf(body).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  return { title: cut(title), preview: cut(rest.slice(0, 20).join(" ")), searchText: plain([title, ...rest].join(" ")) };
}
export const isBlank = (body: NoteNode) => linesOf(body).every((line) => !line.trim());

export const EMPTY_BODY: NoteNode = { type: "doc", content: [{ type: "heading", attrs: { level: 1 } }] };
/** Chữ thường thành ghi chú: dòng đầu là tên. */
export function bodyOf(text: string): NoteNode {
  const block = (line: string) => (line.trim() ? { content: [{ type: "text", text: line.trim() }] } : {});
  const [title = "", ...rest] = text.trim().split(/\r?\n/);
  return { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, ...block(title) }, ...rest.map((line) => ({ type: "paragraph", ...block(line) }))] };
}

/** Danh sách theo nhóm như ứng dụng ghi chú: đã ghim, rồi theo ngày sửa. `dateOf`: ngày của một thời điểm theo múi giờ hồ sơ. */
export function groupNotes<T extends { pinned: boolean; editedAt: string }>(notes: T[], today: string, dateOf: (instant: string) => string): { name: string; notes: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const note of notes) {
    const name = note.pinned ? "Đã ghim" : ageOf(dateOf(note.editedAt), today);
    groups.set(name, [...(groups.get(name) ?? []), note]);
  }
  return [...groups].map(([name, own]) => ({ name, notes: own }));
}
function ageOf(date: string, today: string): string {
  if (date >= today) return "Hôm nay";
  if (date === addDays(today, -1)) return "Hôm qua";
  if (date >= addDays(today, -7)) return "7 ngày trước";
  if (date >= addDays(today, -30)) return "30 ngày trước";
  const month = `Tháng ${Number(date.slice(5, 7))}`;
  return date.slice(0, 4) === today.slice(0, 4) ? month : `${month}, ${date.slice(0, 4)}`;
}
