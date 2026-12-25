import { semesterInput } from "@/modules/academic/schema";
import { createSemester, listSemesters } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listSemesters(tx) });

export const POST = route({
  write: true,
  input: semesterInput,
  run: ({ tx, input }) => createSemester(tx, input),
});
