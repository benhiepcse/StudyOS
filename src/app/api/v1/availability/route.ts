import { getAvailability, updateAvailability } from "@/modules/scheduling/availability";
import { availabilityPatch } from "@/modules/scheduling/schema";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => getAvailability(tx) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: availabilityPatch,
  run: ({ tx, input, version }) => updateAvailability(tx, version!, input),
});
