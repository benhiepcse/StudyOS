import { newSubjectInput, subjectQuery } from "@/modules/academic/schema";
import { createSubject, listSubjects } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: subjectQuery, run: ({ tx, input }) => listSubjects(tx, input) });

export const POST = route({
  write: true,
  input: newSubjectInput,
  run: ({ tx, input }) => createSubject(tx, input),
});
