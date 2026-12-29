import type { StudyPlanSettings } from "./schema";

// Mẫu chỉ là bộ giá trị điền sẵn. Ngày học và giờ mỗi ngày do người dùng chọn, nên mẫu không đụng tới.

type Method = Omit<StudyPlanSettings, "dailyMin" | "frames" | "shareDays">;
export type StudyTemplate = { id: string; name: string; about: string; method: Method };

const BASE: Method = {
  sessionMin: 50, breakMin: 10, bufferPct: 10, paceDays: null, paceGoalMin: null, early: true, finishFirst: true, splitDays: true,
  practicePct: 20, reviewPct: 20, reviewDays: [1, 3, 7], finalReview: true, groupReview: null, practiceNote: null,
};

export const TEMPLATES: StudyTemplate[] = [
  { id: "own", name: "Lý thuyết, 10 câu mới, 10 câu ôn", about: "Học lý thuyết từng phần rồi làm 10 câu mới. Từ phần thứ hai, thêm 10 câu ôn cũ. Cứ hai chương ôn 2 giờ.",
    method: { ...BASE, practicePct: 40, reviewPct: 0, reviewDays: [], finalReview: false, groupReview: { every: 2, minutes: 120 }, practiceNote: "Làm 10 câu mới của phần này. Từ phần thứ hai, làm thêm 10 câu ôn các phần trước." } },
  { id: "sequence", name: "Tuần tự", about: "Học lần lượt từ đầu tới cuối, ôn lại một lần sau 3 ngày.", method: { ...BASE, practicePct: 0, reviewDays: [3] } },
  { id: "weekly", name: "Mỗi tuần một chương", about: "Mỗi chương bắt đầu cách nhau 7 ngày. Cứ hai chương ôn 2 giờ.",
    method: { ...BASE, paceDays: 7, early: false, reviewPct: 0, reviewDays: [], finalReview: false, groupReview: { every: 2, minutes: 120 } } },
  { id: "practice", name: "Lý thuyết và bài tập", about: "Khoảng một phần ba thời gian dành cho bài tập, làm ngay sau khi học.",
    method: { ...BASE, practicePct: 35, reviewPct: 10, reviewDays: [], practiceNote: "Làm bài tập của bài vừa học. Ghi lại câu sai để xem ở buổi ôn." } },
  { id: "recall", name: "Tự nhớ lại", about: "Phiên ngắn. Mỗi lần ôn thì viết ra những gì còn nhớ trước khi mở tài liệu.",
    method: { ...BASE, sessionMin: 45, practicePct: 30, reviewPct: 25, practiceNote: "Gấp tài liệu lại, tự trả lời các ý chính của bài, rồi mới mở ra so." } },
  { id: "spaced", name: "Ôn giãn cách", about: "Ôn sau 1, 3, 7, 14 và 30 ngày. Hợp với kế hoạch dài.", method: { ...BASE, practicePct: 10, reviewPct: 30, reviewDays: [1, 3, 7, 14, 30] } },
  { id: "exam", name: "Ôn thi gấp", about: "Nhiều bài tập, ôn lại ngay hôm sau, ngày cuối ôn tổng. Không chừa giờ dự phòng.",
    method: { ...BASE, sessionMin: 45, bufferPct: 0, practicePct: 30, reviewPct: 30, reviewDays: [1], practiceNote: "Làm đề hoặc bài tập giống đề thi, có bấm giờ." } },
  { id: "project", name: "Học qua dự án", about: "Phần lớn thời gian để làm sản phẩm, phiên dài, không có buổi ôn.",
    method: { ...BASE, sessionMin: 90, breakMin: 15, practicePct: 60, reviewPct: 0, reviewDays: [], finalReview: false, practiceNote: "Làm phần của dự án dùng tới bài này." } },
  { id: "custom", name: "Tự thiết kế", about: "Bắt đầu từ mức cân bằng rồi tự chỉnh.", method: BASE },
];

export const START_SETTINGS: StudyPlanSettings = { ...BASE, dailyMin: [0, 60, 60, 60, 60, 60, 0], frames: [], shareDays: true };
export const withMethod = (settings: StudyPlanSettings, method: Method): StudyPlanSettings => ({ ...settings, ...method });
