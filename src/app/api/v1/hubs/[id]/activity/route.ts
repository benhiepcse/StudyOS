import { activityQuery } from "@/modules/hubs/schema";
import { listActivity } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const GET = route({
  snapshot: true,
  input: activityQuery,
  run: ({ tx, params, input }) => listActivity(tx, params.id, input.cursor),
});
