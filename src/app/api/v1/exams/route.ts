import { newExamInput } from "@/modules/exams/schema";
import { createExam, listExams } from "@/modules/exams/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listExams(tx) });

export const POST = route({
  write: true,
  input: newExamInput,
  run: ({ tx, input }) => createExam(tx, input),
});
