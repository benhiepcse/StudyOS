import { describe, expect, it } from "vitest";
import { buildStudyPlan } from "@/modules/study-plan/engine/build";
import { forecastOf } from "@/modules/study-plan/engine/forecast";
import { studyOptions, withStudyOption } from "@/modules/study-plan/engine/options";
import type { StudyInput, StudySettings, StudyTopic } from "@/modules/study-plan/engine/types";
import { validateStudyPlan } from "@/modules/study-plan/engine/validate";
import { addDays, daysBetween, localParts } from "@/shared/time/local";

const ZONE = "Asia/Ho_Chi_Minh";
const at = (date: string, time = "00:00") => Date.parse(`${date}T${time}:00+07:00`) / 60_000;
const iso = (date: string, time: string) => new Date(at(date, time) * 60_000).toISOString();
const dateOf = (minute: number) => localParts(minute * 60_000, ZONE).date;
const allDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, localStart: "08:00", localEnd: "22:00", kind: "available" as const }));

const settings = (over: Partial<StudySettings> = {}): StudySettings => ({
  dailyMin: [0, 120, 120, 120, 120, 120, 0], frames: [], sessionMin: 50, breakMin: 10, bufferPct: 0, paceDays: null, paceGoalMin: null,
  early: false, finishFirst: true, splitDays: true, shareDays: true, practicePct: 0, reviewPct: 0, reviewDays: [], finalReview: false, groupReview: null, ...over,
});
const topic = (id: string, position: number, over: Partial<StudyTopic> = {}): StudyTopic => ({
  id, groupId: id, difficulty: "medium", importance: "medium", position, needs: [], manualMin: null, left: null, learnedOn: null, reviewDays: [], ...over,
});
const input = (over: Partial<StudyInput>): StudyInput => {
  const topics = over.topics ?? [];
  return {
    now: at("2026-12-27", "12:00"), timezone: ZONE, weekStart: 1, startDate: "2026-12-28", endDate: "2027-01-24", examAt: null, settings: settings(),
    groups: [...new Set(topics.map(({ groupId }) => groupId))].map((id, position) => ({ id, importance: "medium", position })), topics,
    availability: { rules: allDay, exceptions: [] }, fixed: [], blocks: [], kept: [], dailyCapMin: 480, reviewedGroups: [], finalMin: null, relaxed: false, ...over,
  };
};

const chapters = () => input({
  topics: ["A", "B", "C", "D"].flatMap((group, g) => [1, 2, 3].map((n) => topic(`${group}${n}`, g * 3 + n, { groupId: group }))),
  settings: settings({ paceDays: 7, groupReview: { every: 2, minutes: 120 } }),
});
const missingOf = (result: ReturnType<typeof buildStudyPlan>) => result.topics.filter(({ missingMin }) => missingMin).map(({ id }) => id);

describe("bốn chương, bốn tuần", () => {
  it("mỗi tuần một chương, 10 giờ một tuần, ôn ở tuần 2 và 4", () => {
    const plan = input({ ...chapters() }), result = buildStudyPlan(plan);
    expect(result.groups.map(({ startsOn }) => startsOn)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"]);
    expect(result.weeks.map(({ plannedMin }) => plannedMin)).toEqual([600, 600, 600, 600]);
    expect(result.studyDays).toBe(20);
    expect(result.shortages).toEqual([]);
    const reviews = result.sessions.filter(({ kind }) => kind === "review");
    const byWeek = Map.groupBy(reviews, ({ from }) => Math.floor(daysBetween("2026-12-28", dateOf(from)) / 7));
    expect([...byWeek].map(([week, list]) => [week, list.reduce((sum, one) => sum + one.to - one.from, 0), list[0]!.groupIds])).toEqual([[1, 120, ["A", "B"]], [3, 120, ["C", "D"]]]);
    expect(validateStudyPlan(plan, result.sessions)).toEqual([]);
  });

  it("một ngày bị lịch khác chiếm: tuần đó thiếu 2 giờ, ngày khác không tăng", () => {
    const plan = { ...chapters(), fixed: [{ startAt: iso("2027-01-05", "08:00"), endAt: iso("2027-01-05", "22:00") }] }, result = buildStudyPlan(plan);
    expect(result.shortages).toEqual([{ from: "2027-01-04", to: "2027-01-10", minutes: 120, groupId: "B" }]);
    expect(result.weeks.map(({ plannedMin, missingMin }) => [plannedMin, missingMin])).toEqual([[600, 0], [480, 120], [600, 0], [600, 0]]);
    const perDay = Map.groupBy(result.sessions, ({ from }) => dateOf(from));
    for (const list of perDay.values()) expect(list.reduce((sum, one) => sum + one.to - one.from, 0)).toBeLessThanOrEqual(120);
    expect(result.groups.map(({ startsOn }) => startsOn)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18"]);
    expect(validateStudyPlan(plan, result.sessions)).toEqual([]);
  });
});

it("bảng ở PRD 9.1, đúng từng số trước khi làm tròn", () => {
  const names = ["Graph Representation", "Connectivity", "BFS & DFS", "Prim & Kruskal", "Euler & Hamilton"];
  const plan = input({
    endDate: "2027-01-01", topics: names.map((name, i) => topic(name, i, { reviewDays: [1, 3, 7] })),
    settings: settings({ sessionMin: 600, breakMin: 0, practicePct: 20, reviewPct: 20, reviewDays: [1, 3, 7], finalReview: true }),
  });
  const result = buildStudyPlan(plan, 0), days = Map.groupBy(result.sessions, ({ from }) => dateOf(from + 1e-3));
  const table = [...days.values()].map((list) => {
    const learn: Record<string, number> = {};
    for (const one of list) if (one.kind === "learn" || one.kind === "practice") learn[one.topicId!] = Math.round(((learn[one.topicId!] ?? 0) + one.to - one.from) * 100) / 100;
    const reviews = list.filter(({ kind }) => kind === "review" || kind === "final");
    return { learn, review: Math.round(reviews.reduce((sum, one) => sum + one.to - one.from, 0) * 100) / 100, of: reviews.map(({ topicId }) => topicId ?? "all") };
  });
  const [graph, connect, search, tree, euler] = names as [string, string, string, string, string];
  expect(table).toEqual([
    { learn: { [graph]: 96, [connect]: 24 }, review: 0, of: [] },
    { learn: { [connect]: 72, [search]: 28 }, review: 20, of: [graph] },
    { learn: { [search]: 68, [tree]: 32 }, review: 20, of: [connect] },
    { learn: { [tree]: 64, [euler]: 36 }, review: 20, of: [graph, search] },
    { learn: { [euler]: 60 }, review: 60, of: ["all"] },
  ]);
});

/** mulberry32: cùng hạt giống thì cùng dãy số. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInput(seed: number): StudyInput {
  const next = random(seed), pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!, int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1)), odds = (p: number) => next() < p;
  const startDate = addDays("2026-12-28", int(0, 200)), length = int(1, 45), endDate = addDays(startDate, length - 1), groupCount = int(1, 6);
  const reviewDays = pick([[], [1], [1, 3], [1, 3, 7], [2, 5]]), topics: StudyTopic[] = [];
  for (let g = 0; g < groupCount; g++) for (let n = int(1, 5); n > 0; n--) {
    const before = topics.filter(() => odds(.12)).map(({ id }) => id), manual = odds(.2) ? int(1, 30) * 5 + 20 : null;
    topics.push(topic(`t${topics.length}`, topics.length, {
      groupId: `g${g}`, difficulty: pick(["easy", "medium", "hard"]), importance: pick(["low", "medium", "high"]), needs: before, manualMin: manual,
      reviewDays: [...reviewDays], learnedOn: odds(.08) ? addDays(startDate, -int(0, 6)) : null,
    }));
  }
  const busy = (n: number, from: number, to: number) => Array.from({ length: n }, () => { const start = at(addDays(startDate, int(0, length - 1))) + int(from, to) * 5; return { from: start, to: start + int(3, 36) * 5 }; });
  const blocks: (StudyInput["blocks"][number])[] = [];
  for (const one of busy(int(0, 12), 84, 240)) if (!blocks.some((other) => one.from < other.to && other.from < one.to)) blocks.push({ ...one, study: odds(.4) });
  const exam = odds(.4) ? at(endDate) + int(80, 260) * 5 : null, chosen = int(1, 6) * 30 + (odds(.3) ? 5 : 0);
  return input({
    now: at(startDate) + (odds(.3) ? int(0, 1400) : -600), startDate, endDate, examAt: exam, topics,
    groups: Array.from({ length: groupCount }, (_, g) => ({ id: `g${g}`, importance: pick(["low", "medium", "high"]), position: g })),
    availability: {
      rules: odds(.5) ? allDay : [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => (odds(.85) ? [{ weekday, localStart: "19:00", localEnd: "24:00", kind: "available" as const }, { weekday, localStart: "20:30", localEnd: "21:00", kind: "break" as const }] : [])),
      exceptions: busy(int(0, 3), 100, 240).map((one) => ({ startAt: new Date(one.from * 60_000).toISOString(), endAt: new Date(one.to * 60_000).toISOString(), kind: pick(["busy", "available", "break"] as const) })),
    },
    fixed: busy(int(0, 15), 84, 250).map((one) => ({ startAt: new Date(one.from * 60_000).toISOString(), endAt: new Date(one.to * 60_000).toISOString() })),
    blocks, dailyCapMin: pick([90, 240, 480]), weekendCapMin: pick([undefined, 60, 300]),
    settings: settings({
      dailyMin: [0, 1, 2, 3, 4, 5, 6].map(() => (odds(.75) ? chosen : 0)), frames: odds(.25) ? [{ from: "18:00", to: "23:00" }] : [], sessionMin: pick([25, 45, 50, 90, 35]), breakMin: pick([0, 5, 10, 15]),
      bufferPct: pick([0, 10, 25]), paceDays: odds(.4) ? int(2, 10) : null, paceGoalMin: odds(.2) ? int(5, 60) * 10 : null, early: odds(.5), finishFirst: odds(.7), splitDays: odds(.7), shareDays: odds(.7),
      practicePct: pick([0, 20, 35]), reviewPct: pick([0, 20, 30]), reviewDays, finalReview: odds(.5), groupReview: odds(.4) ? { every: int(1, 3), minutes: int(2, 12) * 10 } : null,
    }),
  });
}

it("xếp lại: giữ phiên khóa và bài đã học, chỉ xếp đúng phần còn lại, không ôn trước khi học", () => {
  for (let seed = 1; seed <= 120; seed++) {
    const plan = randomInput(seed), first = buildStudyPlan(plan);
    if (first.sessions.length < 6) continue;
    const now = first.sessions[Math.floor(first.sessions.length / 2)]!.from - 1, future = first.sessions.filter(({ from }) => from > now);
    const kept = future.filter((_, i) => i % 5 === 0), past = first.sessions.filter(({ from }) => from < now);
    const again: StudyInput = {
      ...plan, now, kept, relaxed: true, finalMin: kept.some(({ kind }) => kind === "final") ? 0 : 60,
      reviewedGroups: kept.flatMap(({ kind, groupIds }) => (kind === "review" ? groupIds.slice(-1) : [])),
      topics: plan.topics.map((one) => {
        const minutes = (kind: string) => [...past, ...kept].filter((s) => s.topicId === one.id && s.kind === kind).reduce((sum, { from, to }) => sum + to - from, 0);
        const amount = first.topics.find(({ id }) => id === one.id)!, left = { learn: amount.learnMin - minutes("learn"), practice: amount.practiceMin - minutes("practice") };
        const held = kept.some((s) => s.topicId === one.id && s.kind !== "review"), last = past.findLast((s) => s.topicId === one.id);
        return { ...one, left, learnedOn: one.learnedOn ?? (left.learn + left.practice === 0 && !held && last ? dateOf(last.from) : null) };
      }),
    };
    const result = buildStudyPlan(again);
    expect(validateStudyPlan(again, result.sessions, missingOf(result)), `hạt giống ${seed}`).toEqual([]);
    for (const one of result.topics) {
      const { left, learnedOn } = again.topics.find(({ id }) => id === one.id)!;
      if (!learnedOn) expect(one.learnMin + one.practiceMin).toBe(left!.learn + left!.practice);
    }
  }
}, 60_000);

it("mỗi phương án đều làm hết thiếu giờ, và không đụng ngày thi", () => {
  const plan = { ...chapters(), fixed: [{ startAt: iso("2027-01-05", "08:00"), endAt: iso("2027-01-05", "22:00") }] }, found = studyOptions(plan);
  expect(found.map(({ kind }) => kind)).toEqual(["more_hours", "add_weekday", "slower_pace"]);
  for (const option of found) expect(buildStudyPlan(withStudyOption(plan, option)).missingMin).toBe(0);
  const tight = input({ endDate: "2026-12-29", examAt: at("2026-12-30", "08:00"), topics: [topic("a", 0, { manualMin: 200 }), topic("b", 1, { manualMin: 100, importance: "low" })] });
  expect(buildStudyPlan(tight).missingMin).toBe(60);
  expect(studyOptions(tight)).toEqual([
    { kind: "more_hours", addMin: 30, paceGoalMin: null, dailyMin: [0, 150, 150, 150, 150, 150, 0] }, { kind: "less_content", topicIds: ["b"] },
  ]);
});

describe("dự kiến học xong", () => {
  it("nhịp linh hoạt: học tiếp cùng số giờ mỗi ngày cho tới bài cuối, và dời tới ngày đó thì hết thiếu", () => {
    // 5 bài 100 phút, 100 phút mỗi ngày học: xong từng bài trong tuần đầu, dù kế hoạch chỉ có hai ngày.
    const plan = input({ endDate: "2026-12-29", settings: settings({ dailyMin: [0, 100, 100, 100, 100, 100, 0] }), topics: [1, 2, 3, 4, 5, 6].map((n) => topic(`${n}`, n, { manualMin: 100 })) });
    const found = forecastOf(plan, buildStudyPlan(plan));
    expect(found).toEqual({
      date: "2027-01-04", needMin: 600, endDate: "2027-01-04",
      topics: ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-04"].map((date, i) => ({ id: `${i + 1}`, date })),
    });
    expect(buildStudyPlan({ ...plan, endDate: found.endDate! }).missingMin).toBe(0);
  });
  it("nhịp cố định: chương sau không sớm hơn nhịp đã chọn", () => {
    const plan = { ...chapters(), endDate: "2027-01-10" }, found = forecastOf(plan, buildStudyPlan(plan));
    expect(buildStudyPlan(plan).missingMin).toBeGreaterThan(0);
    expect(found.topics.find(({ id }) => id === "D1")!.date! >= "2027-01-18").toBe(true);
    expect(found.date! >= "2027-01-18" && found.date! <= "2027-01-24").toBe(true);
    expect(buildStudyPlan({ ...plan, endDate: found.endDate! }).topics.every(({ missingMin }) => !missingMin)).toBe(true);
  });
  it("nói cả khi đã quá ngày thi, nhưng không mời dời tới đó; không có giờ học thì không có ngày", () => {
    const plan = input({ endDate: "2026-12-29", examAt: at("2026-12-30", "08:00"), topics: [topic("a", 0, { manualMin: 400 })] });
    expect(forecastOf(plan, buildStudyPlan(plan))).toMatchObject({ date: "2026-12-31", endDate: null });
    const idle = { ...plan, examAt: null, settings: settings({ dailyMin: [0, 0, 0, 0, 0, 0, 0] }) };
    expect(forecastOf(idle, buildStudyPlan(idle))).toMatchObject({ date: null, endDate: null });
  });
  it("đầu vào ngẫu nhiên: bài nào cũng có ngày, và không sớm hơn khi bị cắt ở ngày kết thúc", () => {
    let seen = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plan = randomInput(seed), result = buildStudyPlan(plan);
      if (!result.missingMin || !plan.settings.dailyMin.some(Boolean)) continue;
      const found = forecastOf(plan, result);
      expect(forecastOf(structuredClone(plan), result)).toEqual(found);
      if (missingOf(result).length && found.date) { seen++; expect(found.date >= plan.startDate, `hạt giống ${seed}`).toBe(true); }
      if (found.endDate) expect(missingOf(buildStudyPlan({ ...plan, endDate: found.endDate })), `hạt giống ${seed}`).toEqual([]);
    }
    expect(seen).toBeGreaterThan(10);
  }, 60_000);
});

describe("500 đầu vào ngẫu nhiên", () => {
  it("không phạm luật nào, và cùng đầu vào thì cùng kết quả", () => {
    let planned = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const plan = randomInput(seed), result = buildStudyPlan(plan);
      expect(validateStudyPlan(plan, result.sessions, missingOf(result)), `hạt giống ${seed}`).toEqual([]);
      planned += result.sessions.length;
      // Phút của một bài hoặc nằm trên lịch, hoặc được báo thiếu.
      for (const one of result.topics) {
        const placed = result.sessions.filter(({ topicId, kind }) => topicId === one.id && (kind === "learn" || kind === "practice")).reduce((sum, { from, to }) => sum + to - from, 0);
        expect(placed + one.missingMin, `hạt giống ${seed}, bài ${one.id}`).toBe(one.learnMin + one.practiceMin);
      }
      if (seed % 25 === 0) expect(buildStudyPlan(structuredClone(plan))).toEqual(result);
    }
    expect(planned).toBeGreaterThan(5000);
  }, 60_000);
});
