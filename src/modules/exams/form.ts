import { dayLabel, daysBetween, localParts } from "@/shared/time/local";
import { dateProblem } from "@/shared/ui/DateField";
import { timeProblem } from "@/shared/ui/TimeField";
import { MAX_EXAM_MINUTES, type ExamDTO } from "./domain";

// Hàm thuần của trang và form Lịch thi.

/** Chữ như người dùng gõ. */
export interface ExamValues { subjectId: string; title: string; start: { date: string; time: string }; durationMin: string; location: string; notes: string }

export const readExam = (exam: ExamDTO | null, timezone: string, subjectId = ""): ExamValues => ({
  subjectId: exam ? exam.subjectId ?? "" : subjectId, title: exam?.title ?? "", start: exam ? localParts(exam.startAt, timezone) : { date: "", time: "" },
  durationMin: exam ? String(exam.durationMin) : "", location: exam?.location ?? "", notes: exam?.notes ?? "",
});

/** Kỳ thi cũ có thể không thuộc môn nào, vì thêm từ lịch hoặc vì môn đã bị xóa. Giữ nguyên thì vẫn lưu được. */
export function examProblems({ subjectId, title, start, durationMin }: ExamValues, before: ExamDTO | null): Record<string, string | undefined> {
  const minutes = /^\d{1,4}$/.test(durationMin.trim()) ? Number(durationMin) : 0;
  // Kỳ thi thêm từ lịch có thể dài hơn một ngày; chỉ kiểm tra khi thời lượng được đổi.
  const kept = before !== null && durationMin.trim() === String(before.durationMin);
  return {
    subjectId: subjectId || (before && !before.subjectId) ? undefined : "Chọn môn học.",
    title: title.trim() ? undefined : "Nhập tên kỳ thi.",
    "start.date": start.date ? dateProblem(start.date) : "Chọn ngày thi.",
    "start.time": start.time ? timeProblem(start.time) : "Nhập giờ thi.",
    durationMin: kept || (minutes >= 1 && minutes <= MAX_EXAM_MINUTES) ? undefined : `Nhập số phút, từ 1 đến ${MAX_EXAM_MINUTES}.`,
  };
}

export const examInput = ({ durationMin, ...plain }: Partial<ExamValues>): Record<string, unknown> => ({ ...plain, ...(durationMin !== undefined && { durationMin: Number(durationMin) }) });

/** Còn bao lâu, tính theo ngày của hồ sơ. `days` chỉ có khi còn từ hai ngày trở lên. */
export function countdown({ startAt, endAt }: Pick<ExamDTO, "startAt" | "endAt">, now: number, timezone: string): { past: boolean; label: string; days?: number } {
  if (Date.parse(endAt) <= now) return { past: true, label: "Đã thi" };
  if (Date.parse(startAt) <= now) return { past: false, label: "Đang thi" };
  const today = localParts(now, timezone).date, { date } = localParts(startAt, timezone), days = daysBetween(today, date);
  return days < 2 ? { past: false, label: dayLabel(date, today) } : { past: false, label: `Còn ${days} ngày`, days };
}

/** Sắp tới: gần nhất trước. Đã qua: mới nhất trước. `exams` theo giờ bắt đầu, như máy chủ trả về. */
export const splitExams = <T extends Pick<ExamDTO, "endAt">>(exams: T[], now: number) => ({
  coming: exams.filter(({ endAt }) => Date.parse(endAt) > now),
  past: exams.filter(({ endAt }) => Date.parse(endAt) <= now).reverse(),
});
