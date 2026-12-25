import { hubPatch } from "@/modules/hubs/schema";
import { getHub, updateHub } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getHub(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: hubPatch,
  run: ({ tx, params, input, version }) => updateHub(tx, params.id, version!, input),
});
