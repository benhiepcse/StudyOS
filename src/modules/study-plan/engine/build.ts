import { weekdayOf } from "@/shared/time/local";
import { downTo, minSession, type StudyDay, studyDays } from "./days";
import { lay, type Layout, type Reviews, type Window, type Work } from "./lay";
import { arrange, type Ordered } from "./order";
import type { StudyInput, StudyResult, StudyShortage, StudyTopic } from "./types";

const WEIGHT = { easy: 1, medium: 1.5, hard: 2 };
const sum = (numbers: number[]) => numbers.reduce((total, one) => total + one, 0);

/** Số phút học và luyện của một bài. */
type Amount = { learn: number; practice: number };

/**
 * Kế hoạch học: mỗi bài bao nhiêu phút, học lúc nào, ôn lúc nào. Hàm thuần: không đọc database, đồng hồ hay số ngẫu nhiên, nên
 * cùng dữ liệu vào thì cùng kết quả. `step`: làm tròn tới bao nhiêu phút; 0 chỉ để kiểm bảng ở PRD 9.1.
 */
export function buildStudyPlan(input: StudyInput, step = 5): StudyResult {
  const { settings } = input, min = step ? minSession(settings.sessionMin) : 0;
  const { days, cappedByProfile } = studyDays(input, step), order = arrange(input);
  const windows = settings.paceDays ? paceWindows(input, days, order) : null;
  const groupReviews = reviewsAfter(input, order);
  const total = sum(days.map(({ cap }) => cap));

  // Quỹ ôn: một nửa cho buổi ôn tổng, một nửa cho ôn giãn cách. Tắt phần nào thì phần đó thuộc về học và luyện.
  const spacedOn = settings.reviewDays.length > 0 && days.length > 1, half = settings.reviewPct / 200;
  const share = (spacedOn ? (settings.finalReview ? half : half * 2) : 0) + (settings.finalReview ? half : 0);
  const lastDay = days.findLastIndex(({ cap }) => cap > 0);
  const finalOn = settings.finalReview && input.finalMin !== 0 && lastDay >= 0;
  const finalMin = finalOn ? Math.min(input.finalMin ?? downTo(total * half, step), days[lastDay]!.cap) : 0;
  const middle = days.filter(({ cap }, i) => cap > 0 && i > 0 && (!finalMin || i < lastDay)).length;
  const spacedMin = spacedOn ? Math.max(0, total * share - finalMin) : 0;
  const reviews: Reviews = {
    perDay: middle ? spacedMin / middle : 0, first: input.topics.some(({ learnedOn }) => learnedOn) ? 0 : 1, last: lastDay, finalMin, finalGroups: [...new Set(order.map(({ group }) => group.id))],
  };

  // Mỗi chương (nhịp cố định), hoặc cả kế hoạch (linh hoạt), có một quỹ riêng cho học và luyện.
  const pools = windows && !input.relaxed ? order.map((_, i) => [i]) : [order.map((_, i) => i)];
  const goal = pools.map((members, p) => {
    const reviewMin = sum(members.map((i) => groupReviews[i]?.minutes ?? 0));
    if (!windows || input.relaxed) return Math.max(0, total * (1 - share) - reviewMin);
    const inside = days.slice(windows[p]!.from, windows[p]!.to), own = settings.paceGoalMin ?? sum(inside.map(({ nominal }) => nominal));
    return Math.max(0, own * (1 - share) - reviewMin);
  });
  const fixedOf = (topic: StudyTopic) => topic.learnedOn ? 0 : topic.left ? topic.left.learn + topic.left.practice : topic.manualMin;
  const topicsOf = pools.map((members) => members.flatMap((i) => order[i]!.topics).filter((topic) => !topic.learnedOn));
  const autos = topicsOf.map((topics) => topics.filter((topic) => fixedOf(topic) === null));
  const least = Math.max(min, step);
  const floor = autos.map((topics) => topics.length * least);
  const wanted = goal.map((minutes, p) => minutes - sum(topicsOf[p]!.map((topic) => fixedOf(topic) ?? 0)));

  const run = (pool: number[]) => {
    const amounts = new Map<string, Amount>();
    pools.forEach((_, p) => {
      for (const topic of topicsOf[p]!) { const fixed = fixedOf(topic); if (fixed !== null) amounts.set(topic.id, topic.left ?? split(fixed, input, min, step)); }
      for (const [id, amount] of divide(autos[p]!, pool[p]!, least, input, min, step)) amounts.set(id, amount);
    });
    return { amounts, layout: lay(input, days, worksOf(input, order, amounts, groupReviews), windows, reviews, step) };
  };
  const missingOf = ({ missing }: Layout, p: number) => sum(missing.filter(({ work }) => pools[p]!.includes(work.group)).map(({ minutes }) => minutes));

  let pool = wanted.map((minutes, p) => Math.max(minutes, floor[p]!)), best = run(pool);
  if (step) {
    // Các chỗ trống vụn không dùng hết được: bớt giờ của những bài mà app tự chia, tới khi vừa.
    for (let i = 0; i < 24; i++) {
      const next = pool.map((minutes, p) => (autos[p]!.length ? Math.max(floor[p]!, minutes - Math.ceil(missingOf(best.layout, p) / step) * step) : minutes));
      if (next.every((minutes, p) => minutes === pool[p])) break;
      pool = next;
      best = run(pool);
    }
    // Phần ôn không dùng tới thì trả lại cho học.
    if (!windows && autos[0]!.length && !best.layout.missing.length) {
      for (let extra = downTo(sum(best.layout.spare), step); extra >= Math.max(step, total * .02); extra = downTo(extra / 2, step)) {
        const tried = run([pool[0]! + extra]);
        if (!tried.layout.missing.length) { pool = [pool[0]! + extra]; best = tried; }
      }
    }
  }
  return result(input, days, order, input.relaxed ? null : windows, best, cappedByProfile, windows && !input.relaxed ? goalShortages() : []);

  /** Nhịp cố định, app tự chia giờ: tuần nào lịch thật không đủ quỹ giờ đã chọn thì thiếu, dù mọi bài vẫn có chỗ. */
  function goalShortages(): StudyShortage[] {
    return pools.flatMap((_, p) => {
      if (!autos[p]!.length) return [];
      const lacking = Math.ceil(wanted[p]! - pool[p]!);
      return lacking >= Math.max(min, step) ? [{ ...dates(days, windows![p]!), minutes: downTo(lacking, step), groupId: order[p]!.group.id }] : [];
    });
  }
}

/** Phần luyện ngắn hơn một phiên thì gộp vào phần học. */
function split(total: number, { settings: { practicePct, reviewPct } }: StudyInput, min: number, step: number): Amount {
  const learnPct = Math.max(1, 100 - practicePct - reviewPct);
  const practice = practicePct ? total * practicePct / (learnPct + practicePct) : 0;
  const learn = step ? Math.round((total - practice) / step) * step : total - practice;
  return total - learn < Math.max(min, 1e-6) || learn < min ? { learn: total, practice: 0 } : { learn, practice: total - learn };
}

/** Chia theo độ khó, mỗi bài ít nhất `least`. Làm tròn các mốc cộng dồn, nên tổng không đổi. */
function divide(topics: StudyTopic[], total: number, least: number, input: StudyInput, min: number, step: number): [string, Amount][] {
  const weightOf = (topic: StudyTopic) => WEIGHT[topic.difficulty];
  let free = [...topics], rest = total;
  const minutes = new Map<string, number>();
  for (;;) {
    const weights = sum(free.map(weightOf)), low = free.filter((topic) => rest * weightOf(topic) / weights < least);
    if (!low.length) { for (const topic of free) minutes.set(topic.id, rest * weightOf(topic) / weights); break; }
    for (const topic of low) minutes.set(topic.id, least);
    rest -= least * low.length;
    free = free.filter((topic) => !low.includes(topic));
    if (!free.length) break;
  }
  let edge = 0, rounded = 0;
  return topics.map((topic) => {
    edge += minutes.get(topic.id)!;
    const to = step ? Math.round(edge / step) * step : edge, own = Math.max(to - rounded, step && least);
    rounded += own;
    return [topic.id, split(own, input, min, step)];
  });
}

/** Khoảng ngày của từng chương, đếm từ ngày bắt đầu. Chương không còn ngày nào thì có khoảng rỗng ở cuối. */
function paceWindows({ settings, relaxed }: StudyInput, days: StudyDay[], order: Ordered[]): Window[] {
  const pace = settings.paceDays!, start = (i: number) => Math.min(i * pace, days.length);
  return order.map((_, i) => ({ from: settings.early ? 0 : start(i), to: relaxed ? days.length : start(i + 1) }));
}

/** Sau chương thứ i có buổi ôn chung không. */
function reviewsAfter({ settings: { groupReview }, reviewedGroups }: StudyInput, order: Ordered[]): ({ minutes: number; groupIds: string[] } | null)[] {
  // Khi các chương xen kẽ nhau, một chương xuất hiện nhiều lần: nó chỉ xong ở lần cuối.
  const done: string[] = [];
  return order.map(({ group }, i) => {
    if (order.some((other, n) => n > i && other.group.id === group.id)) return null;
    done.push(group.id);
    if (!groupReview || done.length % groupReview.every || reviewedGroups.includes(group.id)) return null;
    return { minutes: groupReview.minutes, groupIds: done.slice(-groupReview.every) };
  });
}

function worksOf(input: StudyInput, order: Ordered[], amounts: Map<string, Amount>, groupReviews: ReturnType<typeof reviewsAfter>): Work[] {
  const keptEnd = (id: string, kinds: string[]) => Math.max(-Infinity, ...input.kept.filter((one) => one.topicId === id && kinds.includes(one.kind)).map(({ to }) => to));
  return order.flatMap(({ group, topics }, i) => {
    const works = topics.flatMap((topic): Work[] => {
      const { learn, practice } = amounts.get(topic.id) ?? { learn: 0, practice: 0 };
      const notBefore = Math.max(-Infinity, ...topic.needs.map((need) => keptEnd(need, ["learn", "practice"])));
      const base = { group: i, topic, groupIds: [] };
      return [{ ...base, kind: "learn", minutes: learn, notBefore }, { ...base, kind: "practice", minutes: practice, notBefore: Math.max(notBefore, keptEnd(topic.id, ["learn"])) }];
    });
    const review = groupReviews[i];
    const learnedBy = Math.max(-Infinity, ...input.kept.filter((one) => one.topicId && input.topics.some((topic) => topic.id === one.topicId && (review?.groupIds ?? [group.id]).includes(topic.groupId)) && one.kind !== "review").map(({ to }) => to));
    return review ? [...works, { group: i, topic: null, kind: "review" as const, minutes: review.minutes, groupIds: review.groupIds, notBefore: learnedBy }] : works;
  });
}

const dates = (days: StudyDay[], window: Window) => {
  const last = days.length - 1;
  return { from: days[Math.min(window.from, last)]!.date, to: days[Math.max(0, Math.min(window.to - 1, last))]!.date };
};

function result(input: StudyInput, days: StudyDay[], order: Ordered[], windows: Window[] | null, { amounts, layout }: { amounts: Map<string, Amount>; layout: Layout }, cappedByProfile: boolean, lacking: StudyShortage[]): StudyResult {
  const dateOf = (minute: number) => days.find((day) => day.to > minute)!.date;
  const { sessions, missing } = layout, all = dates(days, { from: 0, to: days.length });
  const work = sessions.filter(({ kind, topicId }) => topicId && (kind === "learn" || kind === "practice"));
  const lost = new Map<string, number>();
  for (const { work: { topic }, minutes } of missing) if (topic) lost.set(topic.id, (lost.get(topic.id) ?? 0) + minutes);
  const shortages = [...lacking];
  for (const [group, list] of Map.groupBy(missing, ({ work: { group } }) => (windows ? group : -1))) {
    const minutes = sum(list.map((one) => one.minutes)), groupId = windows ? order[group]!.group.id : null, same = shortages.find((one) => one.groupId === groupId);
    if (same) same.minutes += minutes; else shortages.push({ ...(windows ? dates(days, windows[group]!) : all), minutes, groupId });
  }
  shortages.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return {
    sessions,
    topics: input.topics.map(({ id, learnedOn }) => {
      const mine = work.filter(({ topicId }) => topicId === id), missingMin = lost.get(id) ?? 0, amount = amounts.get(id);
      return { id, learnMin: amount?.learn ?? 0, practiceMin: amount?.practice ?? 0, missingMin, learnedOn: learnedOn ?? (mine.length && !missingMin ? dateOf(mine.at(-1)!.from) : null) };
    }),
    groups: [...new Set(order.map(({ group }) => group))].flatMap((group) => {
      const topics = new Set(input.topics.filter(({ groupId }) => groupId === group.id).map(({ id }) => id)), mine = work.filter(({ topicId }) => topics.has(topicId!));
      return mine.length ? [{ id: group.id, startsOn: dateOf(mine[0]!.from), endsOn: dateOf(mine.at(-1)!.from) }] : [];
    }),
    weeks: weeksOf(input, days, sessions, shortages, dateOf),
    shortages, missingMin: sum(shortages.map(({ minutes }) => minutes)),
    studyDays: new Set(sessions.map(({ from }) => dateOf(from))).size,
    cappedByProfile,
  };
}

function weeksOf({ weekStart }: StudyInput, days: StudyDay[], sessions: StudyResult["sessions"], shortages: StudyShortage[], dateOf: (minute: number) => string): StudyResult["weeks"] {
  const weeks: StudyResult["weeks"] = [];
  for (const { date } of days) {
    if (!weeks.length || weekdayOf(date) === weekStart) weeks.push({ from: date, to: date, plannedMin: 0, missingMin: 0 });
    weeks.at(-1)!.to = date;
  }
  const weekOf = (date: string) => weeks.find(({ to }) => to >= date)!;
  for (const { from, to } of sessions) weekOf(dateOf(from)).plannedMin += to - from;
  // Thiếu trong một khoảng thì báo ở tuần mà khoảng đó kết thúc.
  for (const { to, minutes } of shortages) weekOf(to).missingMin += minutes;
  return weeks;
}

