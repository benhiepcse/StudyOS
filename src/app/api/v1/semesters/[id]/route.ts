import { semesterInput } from "@/modules/academic/schema";
import { deleteSemester, getSemester, updateSemester } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getSemester(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: semesterInput,
  run: ({ tx, params, input, version }) => updateSemester(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteSemester(tx, params.id, version!),
});
