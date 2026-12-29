import { MAX_LEVELS } from "./tree";

// Đọc một danh sách bài được dán vào: mục lục của giáo trình, đề cương, hay danh sách tự gõ.

export const MAX_NAME = 120;
/** Số chủ đề của một môn. */
export const MAX_TOPICS = 500;

export type OutlineItem = { name: string; level: number; /** Dòng thứ mấy trong chữ được dán, từ 1. */ line: number };
/**
 * `long`, `many` và `empty` chặn việc thêm. `deep` và `twice` chỉ để nhắc: mục quá sâu được đưa về cấp cuối cùng, tên trùng
 * vẫn được thêm.
 */
export type OutlineProblem = { kind: "deep" | "twice" | "long" | "many" | "empty"; line: number; name: string };
export type Outline = { items: OutlineItem[]; problems: OutlineProblem[] };
export const blocks = ({ kind }: OutlineProblem) => kind === "long" || kind === "many" || kind === "empty";

const BULLET = /^[-*•●▪◦–—+]\s+(?:\[[ xX]?\]\s*)?/;
const DOTTED = /^(\d+(?:\.\d+)+)[.):]?\s+/;
const NUMBER = /^\d+[.)]\s*(?=\D)/;
const LETTER = /^[a-zđ][.)]\s+/i;
const CHAPTER = /^(?:chương|chapter|phần|part|học phần|module|unit)(?=[\s:.\d]|$)/i;
const SECTION = /^(?:mục|section)(?=[\s:.\d]|$)/i;

/** `rank`: ở cùng độ thụt dòng, số nhỏ hơn là cấp cao hơn. "Chương 1" chứa "1.1", "1.1" chứa dòng gạch đầu. */
function read(text: string): { name: string; rank: number } {
  if (CHAPTER.test(text)) return { name: text, rank: 0 };
  if (SECTION.test(text)) return { name: text, rank: 1 };
  const dotted = DOTTED.exec(text);
  if (dotted) return { name: text.slice(dotted[0].length), rank: 1 + dotted[1]!.split(".").length };
  const number = NUMBER.exec(text);
  if (number) return { name: text.slice(number[0].length), rank: 2 };
  const letter = LETTER.exec(text);
  if (letter) return { name: text.slice(letter[0].length), rank: 8 };
  const bullet = BULLET.exec(text);
  return bullet ? { name: text.slice(bullet[0].length), rank: 9 } : { name: text, rank: 2 };
}

/** Tab đưa tới cột kế tiếp chia hết cho 4, như trong trình soạn thảo. */
function widthOf(indent: string): number {
  let width = 0;
  for (const char of indent) width = char === "\t" ? (Math.floor(width / 4) + 1) * 4 : width + 1;
  return width;
}

/** `levels`: số cấp còn chỗ dưới nơi được dán vào. `room`: số chủ đề còn thêm được. */
export function parseOutline(text: string, levels = MAX_LEVELS, room = MAX_TOPICS): Outline {
  const items: OutlineItem[] = [], problems: OutlineProblem[] = [];
  const open: { width: number; rank: number; names: Set<string> }[] = [];
  const top = new Set<string>();
  text.normalize().split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = i + 1, [, indent = "", body = ""] = /^([\s\u00a0]*)(.*?)\s*$/.exec(raw) ?? [];
    const trimmed = body.replace(/^#+\s+/, "");
    const { name: marked, rank } = read(trimmed), name = marked.replace(/\s+/g, " ").trim();
    if (!name || /^[\d.()\-*•]+$/.test(name)) return;
    const width = widthOf(indent);
    while (open.length && (open.at(-1)!.width > width || (open.at(-1)!.width === width && open.at(-1)!.rank >= rank))) open.pop();
    const depth = open.length, level = Math.min(depth, levels - 1);
    const siblings = open[level - 1]?.names ?? top, key = name.toLowerCase();
    if (depth > level) problems.push({ kind: "deep", line, name });
    if (name.length > MAX_NAME) problems.push({ kind: "long", line, name });
    if (siblings.has(key)) problems.push({ kind: "twice", line, name });
    siblings.add(key);
    items.push({ name, level, line });
    open.push({ width, rank, names: new Set() });
  });
  if (!items.length) problems.push({ kind: "empty", line: 1, name: "" });
  if (items.length > room) problems.push({ kind: "many", line: items[room]!.line, name: items[room]!.name });
  return { items, problems };
}

export const problemText = ({ kind, line, name }: OutlineProblem): string => {
  const short = name.length > 60 ? `${name.slice(0, 60)}…` : name;
  if (kind === "deep") return `Dòng ${line}: “${short}” nằm quá sâu nên được đưa về cấp cuối cùng.`;
  if (kind === "twice") return `Dòng ${line}: “${short}” trùng tên với một mục cùng cấp.`;
  if (kind === "long") return `Dòng ${line}: tên dài quá ${MAX_NAME} ký tự. Hãy rút ngắn.`;
  if (kind === "many") return `Từ dòng ${line} trở đi là quá số lượng: mỗi môn có tối đa ${MAX_TOPICS} chương, mục và bài.`;
  return "Chưa có dòng nào để thêm.";
};
