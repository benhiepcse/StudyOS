import type { StudyGroup, StudyInput, StudyTopic } from "./types";

const RANK = { high: 0, medium: 1, low: 2 };
type Node = { id: string; importance: "low" | "medium" | "high"; position: number };

/** Sắp xếp topo: trong những thứ đã học được, quan trọng hơn đứng trước, rồi tới thứ tự trong danh sách. null khi có vòng. */
export function sorted<T extends Node>(nodes: T[], needs: Map<string, Set<string>>): T[] | null {
  const left = [...nodes].sort((a, b) => RANK[a.importance] - RANK[b.importance] || a.position - b.position || (a.id < b.id ? -1 : 1));
  const done = new Set<string>(), known = new Set(nodes.map(({ id }) => id)), out: T[] = [];
  while (left.length) {
    const at = left.findIndex(({ id }) => [...(needs.get(id) ?? [])].every((need) => done.has(need) || !known.has(need)));
    if (at < 0) return null;
    const [next] = left.splice(at, 1);
    done.add(next!.id);
    out.push(next!);
  }
  return out;
}

export type Ordered = { group: StudyGroup; topics: StudyTopic[] };

/**
 * Chương rồi bài. Khi không cần xong chương trước, hoặc các chương cần lẫn nhau, thì mọi bài là một dãy và "chương" của dãy đó là
 * chương của từng bài.
 */
export function arrange({ groups, topics, settings }: Pick<StudyInput, "groups" | "topics" | "settings">): Ordered[] {
  const needs = new Map(topics.map((topic) => [topic.id, new Set(topic.needs)]));
  const groupOf = new Map(topics.map(({ id, groupId }) => [id, groupId]));
  const between = new Map(groups.map(({ id }) => [id, new Set<string>()]));
  for (const topic of topics) for (const need of topic.needs) {
    const other = groupOf.get(need);
    if (other && other !== topic.groupId) between.get(topic.groupId)!.add(other);
  }
  const chapters = settings.finishFirst || settings.paceDays ? sorted(groups, between) : null;
  if (chapters) return chapters.map((group) => ({ group, topics: sorted(topics.filter(({ groupId }) => groupId === group.id), needs) ?? [] })).filter((one) => one.topics.length);
  const byId = new Map(groups.map((group) => [group.id, group]));
  const out: Ordered[] = [];
  for (const topic of sorted(topics, needs) ?? []) {
    const last = out.at(-1);
    if (last?.group.id === topic.groupId) last.topics.push(topic);
    else out.push({ group: byId.get(topic.groupId)!, topics: [topic] });
  }
  return out;
}
