import type { EventDTO } from "@/modules/calendar/domain";

/** Kỳ thi nhập ở trang Lịch thi dài tối đa một ngày. */
export const MAX_EXAM_MINUTES = 1440;

/** Kỳ thi là một sự kiện của lịch nhìn từ trang Lịch thi: cùng `id` và `version` với `/events/{id}`. */
export type ExamDTO = Pick<EventDTO, "id" | "subjectId" | "title" | "startAt" | "endAt" | "location" | "notes" | "version"> & {
  durationMin: number;
};

export const toExam = ({ id, subjectId, title, startAt, endAt, location, notes, version }: EventDTO): ExamDTO => ({
  id, subjectId, title, startAt, endAt, durationMin: (Date.parse(endAt) - Date.parse(startAt)) / 60_000, location, notes, version,
});
