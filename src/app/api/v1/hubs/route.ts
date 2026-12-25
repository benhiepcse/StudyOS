import { newHubInput } from "@/modules/hubs/schema";
import { createHub, listHubs } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => listHubs(tx) });

export const POST = route({
  write: true,
  input: newHubInput,
  run: ({ tx, input }) => createHub(tx, input),
});
