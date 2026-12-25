import { bandsInput } from "@/modules/grades/schema";
import { getBands, saveBands } from "@/modules/grades/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => getBands(tx) });

export const PUT = route({
  write: true,
  versioned: true,
  input: bandsInput,
  run: ({ tx, input, version }) => saveBands(tx, version!, input),
});
