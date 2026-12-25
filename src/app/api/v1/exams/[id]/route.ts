import { examPatch } from "@/modules/exams/schema";
import { deleteExam, getExam, updateExam } from "@/modules/exams/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getExam(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: examPatch,
  run: ({ tx, params, input, version }) => updateExam(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteExam(tx, params.id, version!),
});
