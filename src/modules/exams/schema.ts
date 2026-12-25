import { z } from "zod";
import { eventFields, hasChange, NO_CHANGE } from "@/modules/calendar/schema";
import { MAX_EXAM_MINUTES } from "./domain";

const DURATION = `Thời gian thi phải là số phút nguyên từ 1 đến ${MAX_EXAM_MINUTES}.`;

const { title, start, location, notes } = eventFields;
const fields = {
  subjectId: z.guid("Chọn môn học."),
  title,
  start,
  durationMin: z.int(DURATION).min(1, DURATION).max(MAX_EXAM_MINUTES, DURATION),
  location,
  notes,
};

export const newExamInput = z.strictObject(fields);
/** Trường không gửi thì giữ nguyên. Chỉ đổi `start` thì thời lượng giữ nguyên. */
export const examPatch = z.strictObject(fields).partial().refine(hasChange, NO_CHANGE);

export type NewExamInput = z.output<typeof newExamInput>;
export type ExamPatch = z.output<typeof examPatch>;
