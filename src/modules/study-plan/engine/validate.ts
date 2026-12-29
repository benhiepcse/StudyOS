import { minuteOf } from "@/modules/scheduling/spans";
import { localParts, weekdayOf } from "@/shared/time/local";
import type { StudyInput, StudySession } from "./types";

// Kiểm kế hoạch bằng cách viết riêng, không dùng lại phần đặt phiên: lỗi ở bên kia không được tự che ở bên này.

export type StudyRule =
  | "PAST" | "RANGE" | "EXAM" | "DAY_OFF" | "DAILY_MAX" | "HOURS" | "FIXED" | "OVERLAP" | "LENGTH" | "PREREQUISITE" | "REVIEW_EARLY" | "PRACTICE_EARLY" | "SHARED_DAY";
export type StudyViolation = { rule: StudyRule; at: number };

const meets = (a: { from: number; to: number }, b: { from: number; to: number }) => a.from < b.to && b.from < a.to;

/** `missing`: các bài còn thiếu giờ. Chưa học xong thì không được ôn. */
export function validateStudyPlan(input: StudyInput, sessions: StudySession[], missing: string[] = []): StudyViolation[] {
  const { settings, timezone, availability } = input, out: StudyViolation[] = [];
  const say = (rule: StudyRule, at: number) => out.push({ rule, at });
  const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  // Đổi giờ địa phương tốn thời gian, nên nhớ theo từng 15 phút: mọi múi giờ đều đổi ở ranh giới đó.
  const known = new Map<number, { date: string; minute: number }>();
  const local = (at: number) => {
    const base = Math.floor(at / 15) * 15;
    let parts = known.get(base);
    if (!parts) {
      const { date, time } = localParts(base * 60_000, timezone);
      known.set(base, (parts = { date, minute: clock(time) }));
    }
    return { date: parts.date, minute: parts.minute + at - base };
  };
  const fixed = input.fixed.map((one) => ({ from: minuteOf(one.startAt), to: minuteOf(one.endAt) }));
  const exceptions = availability.exceptions.map((one) => ({ kind: one.kind, from: minuteOf(one.startAt), to: minuteOf(one.endAt) }));

  const perDay = new Map<string, number>(), all = new Map<string, number>();
  const add = (map: Map<string, number>, from: number, to: number) => {
    for (let at = from; at < to; at += 5) { const { date } = local(at); map.set(date, (map.get(date) ?? 0) + Math.min(5, to - at)); }
  };
  for (const one of input.kept) { add(perDay, one.from, one.to); add(all, one.from, one.to); }
  for (const one of input.blocks) add(all, one.from, one.to);
  const busyDays = new Set(input.blocks.filter(({ study }) => study).flatMap(({ from, to }) => [local(from).date, local(to - 1).date]));

  sessions.forEach((session, i) => {
    const { from, to } = session, { date } = local(from), weekday = weekdayOf(date);
    add(perDay, from, to);
    add(all, from, to);
    if (from < input.now) say("PAST", from);
    if (date < input.startDate || local(to - 1).date > input.endDate) say("RANGE", from);
    if (input.examAt !== null && to > input.examAt) say("EXAM", from);
    if (!settings.dailyMin[weekday]) say("DAY_OFF", from);
    if (to <= from || to - from > settings.sessionMin) say("LENGTH", from);
    if (fixed.some((one) => meets(one, session))) say("FIXED", from);
    if ([...input.blocks, ...input.kept, ...sessions.slice(i + 1)].some((one) => meets(one, session))) say("OVERLAP", from);
    if (!settings.shareDays && busyDays.has(date)) say("SHARED_DAY", from);
    for (let at = from; at < to; at += 5) {
      const now = local(at), minute = now.minute, day = weekdayOf(now.date), covers = (kind: string) => exceptions.some((one) => one.kind === kind && one.from <= at && at < one.to);
      const rule = (kind: string) => availability.rules.some((one) => one.kind === kind && one.weekday === day && clock(one.localStart) <= minute && minute < clock(one.localEnd));
      const open = (covers("available") || (rule("available") && !rule("break"))) && !covers("busy") && !covers("break");
      const framed = !settings.frames.length || settings.frames.some((frame) => clock(frame.from) <= minute && minute < clock(frame.to));
      if (!open || !framed) { say("HOURS", at); break; }
    }
  });
  const touched = new Set(sessions.map(({ from }) => local(from).date));
  for (const date of touched) {
    if (perDay.get(date)! > settings.dailyMin[weekdayOf(date)]! + 1e-6 || all.get(date)! > ([0, 6].includes(weekdayOf(date)) ? input.weekendCapMin ?? input.dailyCapMin : input.dailyCapMin) + 1e-6) say("DAILY_MAX", minuteOf(`${date}T00:00:00Z`));
  }

  const topics = new Map(input.topics.map((topic) => [topic.id, topic])), kept = input.kept;
  const work = (id: string, kind?: string) => [...sessions, ...kept].filter((one) => one.topicId === id && (kind ? one.kind === kind : one.kind === "learn" || one.kind === "practice"));
  const endOf = (list: { to: number }[]) => Math.max(-Infinity, ...list.map(({ to }) => to));
  for (const session of sessions) {
    if (session.kind === "final" || (session.kind === "review" && !session.topicId)) {
      for (const topic of input.topics) {
        if (session.kind === "review" && !session.groupIds.includes(topic.groupId)) continue;
        if (endOf(work(topic.id)) > session.from) say("REVIEW_EARLY", session.from);
      }
      continue;
    }
    const topic = topics.get(session.topicId!)!;
    if (session.kind === "review") {
      if (endOf(work(topic.id)) > session.from || missing.includes(topic.id)) say("REVIEW_EARLY", session.from);
      continue;
    }
    if (session.kind === "practice" && endOf(work(topic.id, "learn")) > session.from) say("PRACTICE_EARLY", session.from);
    for (const need of topic.needs) if (topics.has(need) && endOf(work(need)) > session.from) say("PREREQUISITE", session.from);
  }
  return out;
}
