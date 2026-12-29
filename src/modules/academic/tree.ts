import type { TaskStatus } from "@/modules/tasks/domain";

// Hàm thuần trên cây nội dung của một môn, dùng chung cho server và trình duyệt. Không hàm nào sửa danh sách được đưa vào.

/** Chương, Mục, Bài: tối đa ba cấp dưới môn. */
export const MAX_LEVELS = 3;
export const LEVEL_NAMES = ["Chương", "Mục", "Bài"];
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type TopicDTO = {
  id: string;
  subjectId: string;
  parentId: string | null;
  /** Thứ tự trong các chủ đề cùng cha. */
  position: number;
  name: string;
  notes: string | null;
  durationMin: number | null;
  difficulty: Difficulty;
  priority: "low" | "medium" | "high";
  link: string | null;
  /** Các chủ đề phải học trước. */
  needs: string[];
  /** Chỉ bài (chủ đề không có con) có task. Xong task là xong bài. */
  task: { id: string; title: string; status: TaskStatus; version: number } | null;
  version: number;
};

type Place = Pick<TopicDTO, "id" | "parentId" | "position">;
export type Placed<T> = T & { level: number; hasChildren: boolean };

const byPosition = (a: Place, b: Place) => a.position - b.position || (a.id < b.id ? -1 : 1);

export const childrenOf = <T extends Place>(topics: T[], parentId: string | null): T[] =>
  topics.filter((topic) => topic.parentId === parentId).sort(byPosition);

/** Cả cây theo thứ tự đọc từ trên xuống. `level` 0 là chương. */
export function inOrder<T extends Place>(topics: T[]): Placed<T>[] {
  const groups = Map.groupBy([...topics].sort(byPosition), ({ parentId }) => parentId);
  const visit = (parentId: string | null, level: number): Placed<T>[] =>
    (groups.get(parentId) ?? []).flatMap((topic) => [{ ...topic, level, hasChildren: groups.has(topic.id) }, ...visit(topic.id, level + 1)]);
  return visit(null, 0);
}

/** `id` và mọi thứ bên trong nó, từ trên xuống. */
export function subtree<T extends Place>(topics: T[], id: string): Placed<T>[] {
  const list = inOrder(topics), start = list.findIndex((topic) => topic.id === id);
  if (start < 0) return [];
  const end = list.findIndex((topic, i) => i > start && topic.level <= list[start]!.level);
  return list.slice(start, end < 0 ? undefined : end);
}

/** Các bài của một chủ đề; là chính nó khi nó không có con. */
export const lessonsOf = <T extends Place>(topics: T[], id: string) => subtree(topics, id).filter(({ hasChildren }) => !hasChildren);

export type Progress = { done: number; total: number };
/** Số bài đã xong của từng chủ đề, tính một lần cho cả cây. */
export function progressOf(topics: Pick<TopicDTO, "id" | "parentId" | "position" | "task">[]): Map<string, Progress> {
  const found = new Map<string, Progress>(), parents = new Map(topics.map(({ id, parentId }) => [id, parentId]));
  for (const { id } of topics) found.set(id, { done: 0, total: 0 });
  for (const { id, hasChildren, task } of inOrder(topics)) {
    if (hasChildren) continue;
    for (let at: string | null | undefined = id; at; at = parents.get(at)) {
      const progress = found.get(at)!;
      progress.total++;
      if (task?.status === "completed") progress.done++;
    }
  }
  return found;
}

// Học trước ------------------------------------------------------------------------

type Needing = Place & Pick<TopicDTO, "needs">;
/** Bài `after` phải học sau bài `before`. */
export type Edge = { after: string; before: string };

/** Điều kiện giữa các bài: đặt ở chương nào thì áp dụng cho mọi bài của chương đó. */
export function lessonEdges(topics: Needing[]): Edge[] {
  const edges = new Map<string, Edge>(), lessons = new Map<string, string[]>();
  const of = (id: string) => lessons.get(id) ?? lessons.set(id, lessonsOf(topics, id).map((topic) => topic.id)).get(id)!;
  for (const topic of topics) {
    for (const need of topic.needs) {
      for (const after of of(topic.id)) for (const before of of(need)) edges.set(`${after} ${before}`, { after, before });
    }
  }
  return [...edges.values()];
}

/** Một vòng "phải học trước lẫn nhau", bắt đầu và kết thúc ở cùng một bài; null khi không có. */
export function findLoop(edges: Edge[]): string[] | null {
  const next = Map.groupBy(edges, ({ after }) => after), state = new Map<string, "open" | "done">(), path: string[] = [];
  const visit = (id: string): string[] | null => {
    if (state.get(id) === "done") return null;
    if (state.get(id) === "open") return [...path.slice(path.indexOf(id)), id];
    state.set(id, "open");
    path.push(id);
    for (const { before } of next.get(id) ?? []) {
      const loop = visit(before);
      if (loop) return loop;
    }
    path.pop();
    state.set(id, "done");
    return null;
  };
  for (const id of next.keys()) {
    const loop = visit(id);
    if (loop) return loop;
  }
  return null;
}

/** Điều kiện mà thứ tự trên cây đang làm trái: bài cần học trước lại đứng sau. */
export function brokenEdges(topics: Needing[]): Edge[] {
  const place = new Map(inOrder(topics).map(({ id }, i) => [id, i]));
  return lessonEdges(topics).filter(({ after, before }) => place.get(before)! > place.get(after)!);
}

// Sắp xếp --------------------------------------------------------------------------

export type MoveProblem = { reason: "missing" | "inside" | "deep" } | { reason: "order"; edge: Edge };

export const TOO_DEEP = `Mỗi môn có tối đa ${MAX_LEVELS} cấp: chương, mục, bài.`;
export function moveText(topics: Pick<TopicDTO, "id" | "name">[], problem: MoveProblem): string {
  if ("edge" in problem) {
    const name = (id: string) => topics.find((topic) => topic.id === id)!.name;
    return `“${name(problem.edge.before)}” phải học trước “${name(problem.edge.after)}”, nên không chuyển tới đây được.`;
  }
  return { deep: TOO_DEEP, inside: "Không chuyển được vào bên trong chính nó.", missing: "Không tìm thấy nơi chuyển đến. Hãy tải lại." }[problem.reason];
}

/**
 * Cây sau khi đưa `id` vào chỗ thứ `index` trong các con của `parentId` (tính khi chưa có nó), với `position` đánh lại từ 0.
 * Chỉ từ chối điều kiện học trước mà lần chuyển này làm sai thêm: cây đang sai sẵn thì vẫn sắp lại được.
 */
export function moveTopic<T extends Needing>(topics: T[], id: string, parentId: string | null, index: number): T[] | MoveProblem {
  const moved = subtree(topics, id), list = inOrder(topics), parent = list.find((topic) => topic.id === parentId);
  if (!moved.length || (parentId !== null && !parent)) return { reason: "missing" };
  if (moved.some((topic) => topic.id === parentId)) return { reason: "inside" };
  const height = Math.max(...moved.map(({ level }) => level)) - moved[0]!.level + 1;
  if ((parent ? parent.level + 1 : 0) + height > MAX_LEVELS) return { reason: "deep" };

  const siblings = childrenOf(topics, parentId).filter((topic) => topic.id !== id).map((topic) => topic.id);
  siblings.splice(index, 0, id);
  const left = childrenOf(topics, topics.find((topic) => topic.id === id)!.parentId).filter((topic) => topic.id !== id);
  const position = new Map([...left.map((topic, i) => [topic.id, i] as const), ...siblings.map((one, i) => [one, i] as const)]);
  const next = topics.map((topic) => ({ ...topic, parentId: topic.id === id ? parentId : topic.parentId, position: position.get(topic.id) ?? topic.position }));

  const already = new Set(brokenEdges(topics).map(({ after, before }) => `${after} ${before}`));
  const edge = brokenEdges(next).find(({ after, before }) => !already.has(`${after} ${before}`));
  return edge ? { reason: "order", edge } : next;
}

/** Nơi một chủ đề sẽ đứng: chỗ thứ `index` trong các con của `parentId`, tính khi chưa có nó. */
export type Spot = { parentId: string | null; index: number };
export type Zone = "before" | "inside" | "after";

/** Chỗ thả khi con trỏ đang ở trên, giữa hay dưới dòng `target`. Ngay dưới một chương đang mở là chỗ đầu tiên bên trong nó. */
export function spotAt<T extends Place>(topics: T[], id: string, target: string, zone: Zone, isOpen: (id: string) => boolean): Spot | null {
  const over = topics.find((topic) => topic.id === target);
  if (!over || subtree(topics, id).some((topic) => topic.id === target)) return null;
  const inside = childrenOf(topics, target).filter((topic) => topic.id !== id);
  if (zone === "inside") return { parentId: target, index: inside.length };
  if (zone === "after" && inside.length && isOpen(target)) return { parentId: target, index: 0 };
  const siblings = childrenOf(topics, over.parentId).filter((topic) => topic.id !== id);
  return { parentId: over.parentId, index: siblings.indexOf(over) + (zone === "after" ? 1 : 0) };
}

/** Chỗ đang đứng, theo cùng cách đếm. */
export function spotOf<T extends Place>(topics: T[], id: string): Spot {
  const { parentId } = topics.find((topic) => topic.id === id)!;
  return { parentId, index: childrenOf(topics, parentId).findIndex((topic) => topic.id === id) };
}
export const sameSpot = (a: Spot | null, b: Spot | null) => a?.parentId === b?.parentId && a?.index === b?.index;

export interface Move { id: string; spot: Spot }
/** Danh sách sau các lần chuyển, theo thứ tự. Lần nào không còn làm được, ví dụ mục đã bị xóa ở nơi khác, thì bỏ qua. */
export const withMoves = <T extends Needing>(topics: T[], moves: readonly Move[]): T[] => moves.reduce((list, { id, spot }) => {
  const next = moveTopic(list, id, spot.parentId, spot.index);
  return Array.isArray(next) ? next : list;
}, topics);
