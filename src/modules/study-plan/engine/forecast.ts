import { addDays, daysBetween, localParts } from "@/shared/time/local";
import { buildStudyPlan } from "./build";
import { MAX_PLAN_DAYS, type StudyForecast, type StudyInput, type StudyResult } from "./types";

/** Ngày cuối mà một kế hoạch bắt đầu từ `startDate` có thể tới. Dự kiến cần lịch và giờ rảnh tới tận ngày này. */
export const horizonOf = (startDate: string) => addDays(startDate, MAX_PLAN_DAYS - 1);

/**
 * Khi nào học xong hết bài, nếu giữ nguyên số phút của từng bài, số giờ mỗi ngày và ngày sớm nhất của từng chương, chỉ không dừng ở
 * ngày kết thúc hay ngày thi. Chương nào chưa xong thì học tiếp, không bỏ. Hàm thuần, như `buildStudyPlan`.
 */
export function forecastOf(input: StudyInput, { topics }: StudyResult): StudyForecast {
  const amounts = new Map(topics.map((one) => [one.id, one]));
  const made = buildStudyPlan({
    ...input, endDate: horizonOf(input.startDate), examAt: null, relaxed: true,
    topics: input.topics.map((topic) => ({ ...topic, left: { learn: amounts.get(topic.id)!.learnMin, practice: amounts.get(topic.id)!.practiceMin } })),
  });
  const mine = made.topics.filter((_, i) => !input.topics[i]!.learnedOn);
  const date = mine.every(({ learnedOn }) => learnedOn) ? mine.map(({ learnedOn }) => learnedOn!).sort().at(-1) ?? null : null;
  return {
    date, needMin: mine.reduce((sum, { learnMin, practiceMin }) => sum + learnMin + practiceMin, 0),
    topics: mine.map(({ id, learnedOn }) => ({ id, date: learnedOn })), endDate: date && endFor(input, date),
  };
}

/** Kết thúc ngày nào thì mọi bài có chỗ trong kế hoạch thật. null: ngày đang chọn đã đủ, hoặc chỉ dời ngày thì chưa đủ. */
function endFor(input: StudyInput, date: string): string | null {
  if (date <= input.endDate) return null;
  const exam = input.examAt === null ? null : localParts(input.examAt * 60_000, input.timezone).date;
  const last = [horizonOf(input.startDate), addDays(date, 14), ...(exam ? [exam] : [])].sort()[0]!;
  for (let day = 0; day <= daysBetween(date, last); day++) {
    const endDate = addDays(date, day);
    const made = buildStudyPlan({ ...input, endDate });
    // Nhịp cố định: dời ngày không bù được giờ thiếu trong từng khoảng, nên chỉ cần bài nào cũng có chỗ.
    if (input.settings.paceDays ? made.topics.every((one) => !one.missingMin) : !made.missingMin) return endDate;
  }
  return null;
}
