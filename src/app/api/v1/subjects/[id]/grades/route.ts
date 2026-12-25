import { gradesInput } from "@/modules/grades/schema";
import { getGrades, saveGrades } from "@/modules/grades/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getGrades(tx, params.id) });

export const PUT = route({
  write: true,
  versioned: true,
  input: gradesInput,
  run: ({ tx, params, input, version }) => saveGrades(tx, params.id, version!, input),
});
