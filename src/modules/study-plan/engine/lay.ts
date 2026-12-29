import type { Span } from "@/modules/scheduling/spans";
import { daysBetween } from "@/shared/time/local";
import { downTo, minSession, type StudyDay, upTo } from "./days";
import { MIN_REVIEW, type StudyInput, type StudySession, type StudyTopic } from "./types";

// Đặt phiên vào từng ngày, theo thứ tự của danh sách việc. Không quyết định mỗi bài được bao nhiêu phút: phần đó ở build.ts.

export type Work = {
  /** Thứ tự của chương trong kế hoạch. */
  group: number;
  topic: StudyTopic | null;
  kind: "learn" | "practice" | "review";
  minutes: number;
  groupIds: string[];
  /** Không bắt đầu trước lúc này: phiên đang giữ của bài phải học trước, hoặc của chính bài. */
  notBefore: number;
};
/** Khoảng của từng chương khi nhịp cố định, theo thứ tự ngày; `to` là ngày đầu tiên không còn thuộc nó. */
export type Window = { from: number; to: number };
export type Reviews = { perDay: number; first: number; last: number; finalMin: number; finalGroups: string[] };
export type Layout = { sessions: StudySession[]; missing: { work: Work; minutes: number }[]; /** Phút còn trống của từng ngày. */ spare: number[] };

const EPS = 1e-6;

export function lay(input: StudyInput, days: StudyDay[], works: Work[], windows: Window[] | null, reviews: Reviews, step: number): Layout {
  const { sessionMin, breakMin, splitDays } = input.settings, min = step ? minSession(sessionMin) : 0;
  const sessions: StudySession[] = [], missing: Layout["missing"] = [], spare: number[] = [];
  const queue = works.filter(({ minutes }) => minutes > EPS).map((work) => ({ work, rest: work.minutes }));
  const hopeless = new Set<string>(); // bài bị thiếu giờ thì không ôn: còn chưa học xong
  // Bài nào còn bao nhiêu phần phải làm; hết là đã học xong.
  const open = new Map<string, number>();
  for (const { work } of queue) if (work.topic) open.set(work.topic.id, (open.get(work.topic.id) ?? 0) + 1);
  type Due = { topic: StudyTopic; learned: string; offsets: number[]; soonest: string };
  const due: Due[] = [];
  const learned = (topic: StudyTopic, date: string) => {
    if (topic.reviewDays.length) due.push({ topic, learned: date, offsets: [...topic.reviewDays].sort((a, b) => a - b), soonest: "" });
  };
  const endOfKept = (id: string) => Math.max(...input.kept.filter((one) => one.topicId === id && (one.kind === "learn" || one.kind === "practice")).map(({ to }) => to), -Infinity);
  const waiting: { topic: StudyTopic; at: number }[] = [];
  for (const topic of input.topics) {
    if (open.has(topic.id)) continue;
    const kept = endOfKept(topic.id);
    if (kept > input.now) waiting.push({ topic, at: kept }); else if (topic.learnedOn) learned(topic, topic.learnedOn);
  }

  let pot = 0, at = 0;
  days.forEach((day, i) => {
    const spans: Span[] = day.spans.map((span) => ({ ...span }));
    let room = day.cap;
    const drop = () => { const { work, rest } = queue[at++]!; missing.push({ work, minutes: rest }); if (work.topic) hopeless.add(work.topic.id); };
    while (windows && at < queue.length && i >= (windows[queue[at]!.work.group]?.to ?? 0)) drop();

    /** Một phiên ở chỗ trống sớm nhất, dài nhiều nhất `length`. Phần còn lại của việc không được ngắn hơn một phiên. */
    const put = (rest: number, wanted: number, least: number, after: number, session: Omit<StudySession, "from" | "to">): number => {
      while (spans.length) {
        const span = spans[0]!, start = upTo(Math.max(span.from, after), step ? 5 : 0);
        let length = Math.min(wanted, downTo(span.to - start, step), sessionMin);
        if (rest - length > EPS && rest - length < least - EPS) length = rest - least;
        if (length < least - EPS && !(length > EPS && rest - length <= EPS)) {
          if (start > span.from + EPS && span.to - start <= EPS) { spans.shift(); continue; }
          if (span.to - Math.max(span.from, after) >= Math.min(wanted, sessionMin) - EPS) return 0; // chỗ này đủ rộng: chỉ là không chia được
          spans.shift();
          continue;
        }
        sessions.push({ ...session, from: start, to: start + length });
        span.from = start + length + breakMin;
        if (span.to - span.from < Math.max(least, EPS)) { if (span.to - span.from < MIN_REVIEW || !step) spans.shift(); }
        room -= length;
        return length;
      }
      return 0;
    };

    // Ôn trước, học sau: nhớ lại bài cũ mở đầu buổi học.
    for (const one of waiting.splice(0)) if (one.at <= day.from) learned(one.topic, dateBefore(days, one.at)); else waiting.push(one);
    const final = i === reviews.last ? Math.min(reviews.finalMin, room) : 0;
    if (i >= reviews.first && i <= reviews.last && !(reviews.finalMin && i === reviews.last)) {
      if (day.cap) pot += reviews.perDay;
      const ready = due.filter((one) => one.offsets.length && daysBetween(one.learned, day.date) >= one.offsets[0]! && one.soonest <= day.date)
        .sort((a, b) => a.offsets[0]! - b.offsets[0]! || (a.learned < b.learned ? -1 : a.learned > b.learned ? 1 : a.topic.position - b.topic.position));
      const budget = Math.min(pot, room), count = Math.min(ready.length, Math.floor(budget / MIN_REVIEW + EPS));
      ready.slice(0, count).sort((a, b) => a.topic.position - b.topic.position).forEach((one) => {
        const length = Math.min(Math.max(MIN_REVIEW, downTo(Math.min(budget, count * sessionMin) / count, step)), sessionMin);
        const placed = put(length, length, MIN_REVIEW, 0, { topicId: one.topic.id, kind: "review", groupIds: [] });
        if (!placed) return;
        pot -= placed;
        // Mốc bị trễ tới mốc sau thì hai lần thành một.
        const gone = daysBetween(one.learned, day.date);
        one.offsets = one.offsets.slice(1).filter((offset) => offset > gone);
        one.soonest = addOne(day.date);
      });
    }

    while (at < queue.length) {
      const entry = queue[at]!, { work } = entry, left = room - final;
      if (windows && i < windows[work.group]!.from) break;
      if (work.notBefore >= day.to || left < Math.min(min, entry.rest) - EPS || left <= EPS) break;
      if (!splitDays && work.kind === "learn" && entry.rest === work.minutes && left < day.cap - final - EPS) {
        const whole = entry.rest + (queue[at + 1]?.work.topic === work.topic ? queue[at + 1]!.rest : 0);
        if (whole > left + EPS && days.some((other, n) => n > i && other.cap >= whole)) break;
      }
      const today = Math.min(entry.rest, left), parts = Math.ceil(today / sessionMin - EPS);
      const placed = put(entry.rest, upTo(today / parts, step), min, work.notBefore, { topicId: work.topic?.id ?? null, kind: work.kind, groupIds: work.groupIds });
      if (!placed) break;
      entry.rest -= placed;
      if (entry.rest > EPS) continue;
      at++;
      if (!work.topic) continue;
      const parts2 = open.get(work.topic.id)! - 1;
      open.set(work.topic.id, parts2);
      if (!parts2 && !hopeless.has(work.topic.id)) {
        const kept = endOfKept(work.topic.id);
        if (kept > day.to) waiting.push({ topic: work.topic, at: kept }); else learned(work.topic, day.date);
      }
    }

    if (final >= MIN_REVIEW && at >= queue.length && reviews.finalGroups.length) {
      let rest = final;
      while (rest > EPS) {
        const placed = put(rest, upTo(rest / Math.ceil(rest / sessionMin - EPS), step), MIN_REVIEW, 0, { topicId: null, kind: "final", groupIds: reviews.finalGroups });
        if (!placed) break;
        rest -= placed;
      }
    }
    spare.push(Math.max(0, room));
  });
  while (at < queue.length) { const { work, rest } = queue[at++]!; missing.push({ work, minutes: rest }); }
  return { sessions: sessions.sort((a, b) => a.from - b.from), missing, spare };
}

const addOne = (date: string) => String(Temporal.PlainDate.from(date).add({ days: 1 }));
const dateBefore = (days: StudyDay[], minute: number) => days.findLast((day) => day.from < minute)?.date ?? days[0]!.date;
