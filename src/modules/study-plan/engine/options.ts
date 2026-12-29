import { addDays, daysBetween, localParts } from "@/shared/time/local";
import { buildStudyPlan } from "./build";
import { studyDays } from "./days";
import { MAX_PLAN_DAYS, type StudyInput, type StudyOption } from "./types";

const RANK = { low: 0, medium: 1, high: 2 };
const MAX_DAY = 720;

/** Dữ liệu vào sau khi người dùng nhận một phương án. */
export function withStudyOption(input: StudyInput, option: StudyOption): StudyInput {
  switch (option.kind) {
    case "more_hours":
    case "add_weekday": return { ...input, settings: { ...input.settings, dailyMin: option.dailyMin, paceGoalMin: option.paceGoalMin } };
    case "more_days": return { ...input, endDate: option.endDate };
    case "slower_pace": return { ...input, endDate: option.endDate, settings: { ...input.settings, paceDays: option.paceDays, paceGoalMin: option.paceGoalMin } };
    case "less_content": {
      const topics = input.topics.filter(({ id }) => !option.topicIds.includes(id));
      return { ...input, topics, groups: input.groups.filter(({ id }) => topics.some(({ groupId }) => groupId === id)) };
    }
  }
}

/** Các cách để kế hoạch không còn thiếu giờ. Mỗi cách đều được xếp thử, nên cách nào không đủ thì không có trong danh sách. */
export function studyOptions(input: StudyInput): StudyOption[] {
  const { settings, startDate, endDate } = input;
  const enough = (option: StudyOption) => buildStudyPlan(withStudyOption(input, option)).missingMin === 0;
  const first = (candidates: Iterable<StudyOption>) => { for (const one of candidates) if (enough(one)) return [one]; return []; };
  // Thêm giờ hay giãn nhịp thì mỗi chương vẫn cần đúng số phút như trước.
  const paceGoalMin = settings.paceDays ? settings.paceGoalMin ?? goalNow() : null;
  function goalNow() {
    const { days } = studyDays(input, 5), pace = settings.paceDays!, goals: number[] = [];
    for (let i = 0; i < days.length; i += pace) goals.push(days.slice(i, i + pace).reduce((sum, { nominal }) => sum + nominal, 0));
    return Math.max(...goals);
  }
  const lastDate = input.examAt === null ? addDays(startDate, MAX_PLAN_DAYS - 1) : localParts(input.examAt * 60_000, input.timezone).date;
  const room = Math.min(daysBetween(endDate, lastDate), 180);
  const usual = Math.max(...settings.dailyMin);

  function* hours(): Generator<StudyOption> {
    for (let addMin = 15; usual && usual + addMin <= MAX_DAY; addMin += 15) yield { kind: "more_hours", addMin, paceGoalMin, dailyMin: settings.dailyMin.map((one) => one && one + addMin) };
  }
  function* weekdays(): Generator<StudyOption> {
    for (const weekday of [6, 0, 1, 2, 3, 4, 5]) if (!settings.dailyMin[weekday]) yield { kind: "add_weekday", weekday, paceGoalMin, dailyMin: settings.dailyMin.map((one, i) => (i === weekday ? usual : one)) };
  }
  function* later(): Generator<StudyOption> {
    for (let days = 1; days <= room; days += days < 14 ? 1 : 7) yield { kind: "more_days", addDays: days, endDate: addDays(endDate, days) };
  }
  function* slower(): Generator<StudyOption> {
    if (!settings.paceDays) return;
    const count = input.groups.length;
    for (let paceDays = settings.paceDays + 1; paceDays <= settings.paceDays * 2 + 7; paceDays++) {
      const needed = addDays(startDate, paceDays * count - 1), end = needed > endDate ? needed : endDate;
      if (end > lastDate) return;
      yield { kind: "slower_pace", paceDays, paceGoalMin, endDate: end };
    }
  }
  /** Chỉ khi có bài không vừa. Bỏ dần bài ít quan trọng nhất, đứng cuối nhất, mà không bài nào còn lại cần. */
  function* less(): Generator<StudyOption> {
    const left = input.topics.filter(({ learnedOn }) => !learnedOn), topicIds: string[] = [];
    while (left.length > 1) {
      const free = left.filter(({ id }) => !left.some(({ needs }) => needs.includes(id)));
      if (!free.length) return;
      const drop = free.sort((a, b) => RANK[a.importance] - RANK[b.importance] || b.position - a.position)[0]!;
      topicIds.push(drop.id);
      left.splice(left.indexOf(drop), 1);
      yield { kind: "less_content", topicIds: [...topicIds] };
    }
  }
  return [...first(hours()), ...first(weekdays()), ...first(settings.paceDays ? slower() : later()), ...(buildStudyPlan(input).topics.some(({ missingMin }) => missingMin) ? first(less()) : [])];
}
