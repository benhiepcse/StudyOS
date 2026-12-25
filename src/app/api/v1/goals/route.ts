import { newGoalInput } from "@/modules/goals/schema";
import { createGoal, listGoals } from "@/modules/goals/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => listGoals(tx) });

export const POST = route({
  write: true,
  input: newGoalInput,
  run: ({ tx, input }) => createGoal(tx, input),
});
