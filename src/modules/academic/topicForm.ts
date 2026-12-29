import type { Difficulty, TopicDTO } from "./tree";

// Hàm thuần của form sửa chương, mục, bài.

export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: "Dễ", medium: "Vừa", hard: "Khó" };

export interface TopicValues { name: string; durationMin: string; difficulty: Difficulty; priority: TopicDTO["priority"]; link: string; needs: string[]; notes: string }

export const readTopic = (topic: TopicDTO): TopicValues => ({
  name: topic.name, durationMin: topic.durationMin === null ? "" : String(topic.durationMin), difficulty: topic.difficulty,
  priority: topic.priority, link: topic.link ?? "", needs: topic.needs, notes: topic.notes ?? "",
});

export const topicProblems = ({ name, durationMin }: TopicValues): Record<string, string | undefined> => ({
  name: name.trim() ? undefined : "Nhập tên.",
  durationMin: !durationMin.trim() || /^\d{1,5}$/.test(durationMin.trim()) ? undefined : "Nhập số phút, ví dụ 90.",
});

export const topicInput = ({ durationMin, ...changed }: Partial<TopicValues>): Record<string, unknown> =>
  ({ ...changed, ...(durationMin !== undefined && { durationMin: durationMin.trim() ? Number(durationMin) : null }) });
