import { newPlanInput } from "@/modules/scheduling/schema";
import { createPlan, getPlan, listHistory } from "@/modules/scheduling/service";
import { withActor } from "@/shared/db/client";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listHistory(tx) });

export const POST = route({
  write: true,
  input: newPlanInput,
  run: ({ tx, input }) => createPlan(tx, input),
  finish: ({ id }, { userId }) => withActor(userId, (tx) => getPlan(tx, id), { snapshot: true }),
});
