import { createHash } from "node:crypto";
import { fixedBetween } from "@/modules/calendar/fixed";
import { listTopics } from "@/modules/academic/topic-service";
import { inOrder, lessonEdges, type TopicDTO } from "@/modules/academic/tree";
import { readRules } from "@/modules/scheduling/availability";
import { readLimits } from "@/modules/scheduling/schema";
import type { AvailabilityException } from "@/modules/scheduling/types";
import type { Tx } from "@/shared/db/client";
import { ApiError, invalid } from "@/shared/http/errors";
import { localParts } from "@/shared/time/local";
import { dayRange } from "@/shared/time/range";
import type { StudyGroup, StudyInput, StudyTopic } from "./engine/types";
import type { StudyPlanSettings } from "./schema";

// Đọc dữ liệu vào của engine kế hoạch học. RLS chỉ cho thấy dữ liệu của người gọi.

export const minuteOf = (time: string | Date) => new Date(time).getTime() / 60_000;
type Around = Pick<StudyInput, "now" | "timezone" | "weekStart" | "availability" | "fixed" | "blocks" | "dailyCapMin" | "weekendCapMin">;

/** Mọi thứ quanh kế hoạch: giờ rảnh, giới hạn, lịch cố định và phiên khác. `except`: kế hoạch đang được xếp lại. */
export async function around(tx: Tx, now: string, { startDate, endDate }: { startDate: string; endDate: string }, except: string | null = null): Promise<Around> {
  const [profile] = await tx<{ timezone: string; weekStart: number; settings: Record<string, unknown> }[]>`
    select timezone, week_start as "weekStart", settings from app.profiles where id = app.actor_id()`;
  if (!profile) throw new ApiError("NOT_FOUND", 404);
  const { timezone, weekStart } = profile;
  const day = (date: string) => dayRange(Temporal.PlainDate.from(date), timezone);
  const today = localParts(Date.parse(now), timezone).date, first = startDate > today ? startDate : today;
  const range = { from: day(first).from, to: day(endDate > first ? endDate : first).to };
  const exceptions = await tx<{ kind: AvailabilityException["kind"]; startAt: Date; endAt: Date }[]>`
    select kind, start_at as "startAt", end_at as "endAt" from app.availability_exceptions
    where end_at > ${range.from.toString()} and start_at < ${range.to.toString()} order by start_at, id`;
  const fixed = await fixedBetween(tx, range);
  const blocks = await tx<{ startAt: Date; endAt: Date; study: boolean }[]>`
    select start_at as "startAt", end_at as "endAt", study_plan_id is not null as study from app.time_blocks
    where deleted_at is null and placement = 'placed' and start_at < ${range.to.toString()} and end_at > ${range.from.toString()}
      and start_at > ${range.from.subtract({ hours: 24 }).toString()} ${except ? tx`and study_plan_id is distinct from ${except}` : tx``}
    order by start_at, id`;
  const { dailyCapMin, weekendCapMin } = readLimits(profile.settings);
  return {
    now: minuteOf(now), timezone, weekStart, dailyCapMin, weekendCapMin,
    availability: { rules: (await readRules(tx)).rules, exceptions: exceptions.map(({ kind, startAt, endAt }) => ({ kind, startAt: startAt.toISOString(), endAt: endAt.toISOString() })) },
    fixed: fixed.map(({ startAt, endAt }) => ({ startAt, endAt })),
    blocks: blocks.map(({ startAt, endAt, study }) => ({ from: minuteOf(startAt), to: minuteOf(endAt), study })),
  };
}

export type Lesson = TopicDTO & { chapterId: string; place: number };
export type Tree = { topics: TopicDTO[]; lessons: Map<string, Lesson>; chapters: Map<string, TopicDTO>; needs: Map<string, Set<string>> };

/** Các bài của môn, mỗi bài kèm chương cấp một chứa nó. */
export async function readTree(tx: Tx, subjectId: string): Promise<Tree> {
  const topics = await listTopics(tx, subjectId), parents = new Map(topics.map(({ id, parentId }) => [id, parentId]));
  const top = (id: string): string => { const parent = parents.get(id); return parent ? top(parent) : id; };
  const lessons = new Map(inOrder(topics).flatMap(({ level: _, hasChildren, ...topic }, place) => (hasChildren ? [] : [[topic.id, { ...topic, chapterId: top(topic.id), place }] as const])));
  const needs = new Map<string, Set<string>>();
  for (const { after, before } of lessonEdges(topics)) needs.set(after, (needs.get(after) ?? new Set()).add(before));
  return { topics, lessons, chapters: new Map(topics.filter(({ parentId }) => !parentId).map((topic) => [topic.id, topic])), needs };
}

/** Bài phải học trước trong số `chosen`. Đi qua cả bài không được chọn: A cần B, B cần C, thì A vẫn sau C. */
export function needsWithin({ needs }: Tree, id: string, chosen: ReadonlySet<string>): string[] {
  const found = new Set<string>(), seen = new Set<string>();
  const visit = (one: string) => {
    for (const need of needs.get(one) ?? []) {
      if (seen.has(need)) continue;
      seen.add(need);
      if (chosen.has(need)) found.add(need); else visit(need);
    }
  };
  visit(id);
  found.delete(id);
  return [...found];
}

export const groupsOf = (tree: Tree, topics: StudyTopic[]): StudyGroup[] =>
  [...new Set(topics.map(({ groupId }) => groupId))].map((id) => {
    const chapter = tree.chapters.get(id);
    return { id, importance: chapter?.priority ?? "medium", position: chapter?.position ?? 0 };
  });

export const engineSettings = ({ practiceNote: _, ...settings }: StudyPlanSettings): StudyInput["settings"] => settings;

/** Giờ bắt đầu thi. Kỳ thi phải là của môn này và chưa qua. */
export async function examStart(tx: Tx, id: string, subjectId: string, now: string): Promise<Date> {
  const [exam] = await tx<{ startAt: Date; subjectId: string | null }[]>`
    select start_at as "startAt", subject_id as "subjectId" from app.calendar_events where id = ${id} and kind = 'exam' and deleted_at is null`;
  if (!exam || exam.subjectId !== subjectId) throw invalid({ examId: ["Không tìm thấy kỳ thi này của môn. Hãy chọn lại."] });
  if (exam.startAt <= new Date(now)) throw invalid({ examId: ["Kỳ thi này đã qua."] });
  return exam.startAt;
}

export const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
